import ActivityPicker from "./ActivityPicker.tsx";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import type { BodyEntry } from "../../body/api.ts";
import type { LoggedWorkout } from "../../logbook/api.ts";
import type { Sex, User } from "../../auth/api.ts";
import { getMe, peekMe, updateMe, updateSex } from "../../auth/api.ts";
import { getBody, peekBody, localToday, formatEntryDate } from "../../body/api.ts";
import { getLogs, peekLogs } from "../../logbook/api.ts";
import { buildSeries, dayIndex } from "../../insights/bodySeries.ts";
import {
    ACTIVITY_LEVELS, KCAL_PER_KG, activityFactor, activityFromSessions, ageInYears, weeklyRate, type ActivityKey, type Goal,
} from "../../../utils/bodyMath.ts";
import {
    DEFAULT_RATE, MACRO_STORE, PROTEIN_OPTIONS, RATES, arrivalDate, formatArrival, macroPlan, targetProblem, weeksToTarget,
} from "./macroPlan.ts";
import { getExpenditure, getTargets, getWeeklyCheckIn } from "../../food/api.ts";
import PlanChart from "./PlanChart.tsx";
import LogWeightButton from "../../body/LogWeightButton.tsx";
import InfoHint from "../../../components/general/InfoHint.tsx";
import MethodLink from "../../methods/MethodLink.tsx";
import "../../../assets/css/insights-shared.css";
import "../../../assets/css/tools-shared.css";
import "../tool-pages.css";
import CardHeader from "../../../components/ui/CardHeader.tsx";
import PageHeader from "../../../components/ui/PageHeader.tsx";
import Card from "../../../components/ui/Card.tsx";
import StatGrid from "../../../components/ui/StatGrid.tsx";
import Field from "../../../components/ui/Field.tsx";
import Input from "../../../components/ui/Input.tsx";
import Button from "../../../components/ui/Button.tsx";
import Segmented from "../../../components/general/Segmented.tsx";
import UsePlanButton from "./UsePlanButton.tsx";
import WhatIfCard from "./WhatIfCard.tsx";
import { useFeature, usePreferences } from "../../../context/PreferencesContext.tsx";
import {t} from "../../../i18n/index.ts";

const DAY = 86_400_000;
/** A body fat reading older than this isn't used for resting energy. */
const BODY_FAT_MAX_AGE_DAYS = 60;
/** A weigh-in older than this makes the weight, and so the target, stale. */
const STALE_WEIGHT_DAYS = 14;
/** How much weight history the plan chart shows. */
const HISTORY_DAYS = 56;
const STORE = MACRO_STORE;
const MEALS = [3, 4, 5];
const QUALITY: Record<string, string> = { Low: t("an early estimate"), Medium: t("a fair estimate"), High: t("a good estimate"), Imported: t("from your MacroFactor import") };
/** How far ahead the plan looks: far enough to mean something, short enough that 7700 kcal/kg still holds. */
const PROJECTION_WEEKS = 12;

/** What each level means in training terms; matches how the suggestion is picked from logged sessions. */
const ACTIVITY_DESC: Record<ActivityKey, string> = {
    sedentary: t("Desk job, little exercise"),
    light: t("Training 1–2 times a week"),
    moderate: t("Training 3–4 times a week"),
    very: t("Training 5+ times a week"),
    extra: t("Hard training and a physical job"),
};

const GOALS: { value: Goal; label: string }[] = [
    { value: "lose", label: t("Lose") },
    { value: "maintain", label: t("Maintain") },
    { value: "gain", label: t("Gain") },
];

const num = (n: number, d = 1) => n.toLocaleString("en-GB", { maximumFractionDigits: d });
const kcal = (n: number) => Math.round(n).toLocaleString("en-GB");
const signed = (n: number, d = 1) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${num(Math.abs(n), d)}`;
/** "3 wk ago", "5 mo ago", "2 y ago": how old a weigh-in is, short enough for one row. */
const ago = (days: number) => days < 60 ? t("{value} wk ago", { value: Math.round(days / 7) }) : days < 730 ? t("{value} mo ago", { value: Math.round(days / 30.4) }) : t("{value} y ago", { value: Math.floor(days / 365) });
const parse = (v: string) => { const n = Number(v.trim().replace(",", ".")); return v.trim() && Number.isFinite(n) ? n : null; };

/** Small line icons for the "You" rows, drawn inline (24 × 24, stroke only). */
interface Saved { goal: Goal; rate: number; protein: number | null; meals: number; target: number | null }
function readSaved(): Saved {
    try {
        const s = JSON.parse(localStorage.getItem(STORE) ?? "{}") as Partial<Saved>;
        const goal = GOALS.some(g => g.value === s.goal) ? s.goal! : "maintain";
        const rate = typeof s.rate === "number" && RATES[goal].includes(s.rate) ? s.rate : DEFAULT_RATE[goal];
        const protein = typeof s.protein === "number" && PROTEIN_OPTIONS.includes(s.protein) ? s.protein : null;
        const meals = typeof s.meals === "number" && MEALS.includes(s.meals) ? s.meals : 3;
        const target = typeof s.target === "number" && s.target > 0 ? s.target : null;
        return { goal, rate, protein, meals, target };
    } catch {
        return { goal: "maintain", rate: 0, protein: null, meals: 3, target: null };
    }
}

/** Whole percentages that add up to 100 (largest remainder), so the bar never reads 101%. */
function wholePercents(values: number[]): number[] {
    const total = values.reduce((a, b) => a + b, 0);
    if (!total) return values.map(() => 0);
    const exact = values.map(v => (v / total) * 100);
    const out = exact.map(Math.floor);
    const order = exact.map((v, i) => [v - Math.floor(v), i] as const).sort((a, b) => b[0] - a[0]);
    const short = 100 - out.reduce((a, b) => a + b, 0);
    for (let k = 0; k < short; k++) out[order[k][1]]++;
    return out;
}

/** Sessions a week over the last four weeks of logged workouts. */
function recentSessionsPerWeek(logs: LoggedWorkout[], now = Date.now()): number | null {
    if (!logs.length) return null;
    const since = now - 28 * DAY;
    return logs.filter(l => new Date(l.loggedAt).getTime() >= since).length / 4;
}

/**
 * How your real trend compares with the plan, and what to change if it's off.
 * The adjustment is the gap in kg a week turned into daily kcal, rounded to 50
 * and kept to 100–300 kcal: enough to matter, small enough to check again after.
 */
function planCheck(planned: number, actual: number): { tone: "ok" | "off"; text: string } {
    const gapKcal = ((planned - actual) * KCAL_PER_KG) / 7;
    const adjust = Math.sign(gapKcal) * Math.min(300, Math.max(100, Math.round(Math.abs(gapKcal) / 50) * 50));
    const change = `${adjust > 0 ? "+" : "−"}${Math.abs(adjust)} kcal`;
    if (Math.abs(planned) < 0.01) {
        return Math.abs(actual) <= 0.15
            ? { tone: "ok", text: t("Your weight is holding steady, as planned.") }
            : { tone: "off", text: actual < 0 ? t("You're losing {rate} kg a week instead of holding. Try {change} a day.", { rate: num(Math.abs(actual), 2), change }) : t("You're gaining {rate} kg a week instead of holding. Try {change} a day.", { rate: num(Math.abs(actual), 2), change }) };
    }
    const ratio = actual / planned;
    if (ratio >= 0.6 && ratio <= 1.5) return { tone: "ok", text: t("Your trend matches the plan. Keep going.") };
    const word = planned < 0 ? "losing" : "gaining";
    const how = ratio < 0 ? t("{value} {value2} kg a week", { value: planned < 0 ? "gaining" : "losing", value2: num(Math.abs(actual), 2) }) : t("{word} {value} kg a week", { word, value: num(Math.abs(actual), 2) });
    return { tone: "off", text: t("You're {how}, against {value} planned. Try {change} a day, then check again in 2–3 weeks.", { how, value: num(Math.abs(planned), 2), change }) };
}

function MacroPage() {
    const [user, setUser] = useState<User | null>(() => peekMe() ?? null);
    const [body, setBody] = useState<BodyEntry[]>(() => peekBody() ?? []);
    const [logs, setLogs] = useState<LoggedWorkout[]>(() => peekLogs() ?? []);

    // What you typed here; null = the number Bloom already has.
    const [typedWeight, setWeight] = useState<string | null>(null);
    const [typedHeight, setHeight] = useState<string | null>(null);
    const [typedBodyFat, setBodyFat] = useState<string | null>(null);
    const [activity, setActivity] = useState<ActivityKey | null>(null);
    const [saved, setSaved] = useState<Saved>(readSaved);
    const [target, setTarget] = useState(() => (saved.target ? num(saved.target) : ""));
    /** The pinned answer is for while the real one is off screen. */
    const hero = useRef<HTMLDivElement>(null);
    const [heroShown, setHeroShown] = useState(false);
    useEffect(() => {
        if (!hero.current) return;
        const io = new IntersectionObserver(([e]) => setHeroShown(e.isIntersecting), { threshold: 0.5 });
        io.observe(hero.current);
        return () => io.disconnect();
    }, []);
    /** Picked here; null = what your profile says. Nothing on this page changes your profile until you save it. */
    const [pickedSex, setPickedSex] = useState<Sex | null>(null);
    const [profileSaving, setProfileSaving] = useState<"busy" | "failed" | null>(null);
    const [measured, setMeasured] = useState<{ kcal: number; quality: string } | null>(null);
    const [currentKcal, setCurrentKcal] = useState<number | null>(null);
    const [editingYou, setEditingYou] = useState(false);

    useEffect(() => {
        getMe().then(setUser).catch(() => {});
        getBody().then(setBody).catch(() => {});
        getLogs().then(setLogs).catch(() => {});
    }, []);

    // ── What we know about you ──
    const weightSeries = useMemo(() => buildSeries(body, "weight"), [body]);
    const trendWeight = weightSeries.at(-1)?.trend ?? user?.weight ?? null;
    const today = dayIndex(localToday());
    const lastWeighIn = weightSeries.at(-1) ?? null;
    const weighInAge = lastWeighIn ? today - lastWeighIn.day : null;
    const recentBodyFat = useMemo(() => {
        const series = buildSeries(body, "bodyFat");
        const last = series.at(-1);
        if (!last) return null;
        const ageDays = dayIndex(localToday()) - last.day;
        return ageDays <= BODY_FAT_MAX_AGE_DAYS ? { value: last.trend, date: last.date } : null;
    }, [body]);
    const trendRate = useMemo(() => {
        const since = dayIndex(localToday()) - 28;
        return weeklyRate(weightSeries.filter(p => p.day >= since).map(p => ({ day: p.day, kg: p.raw })));
    }, [weightSeries]);
    const recentWeights = useMemo(() => weightSeries.filter(p => p.day >= today - HISTORY_DAYS), [weightSeries, today]);
    const birthDate = user?.birthDate;
    const age = useMemo(() => {
        if (!birthDate) return null;
        const [y, m, d] = birthDate.split("-").map(Number);
        const thing = new Date();
        return ageInYears([y, m, d], [thing.getFullYear(), thing.getMonth() + 1, thing.getDate()]);
    }, [birthDate]);
    const sessions = useMemo(() => recentSessionsPerWeek(logs), [logs]);
    const suggestedActivity: ActivityKey = activityFromSessions(sessions ?? user?.activeDays ?? 0);

    const weight = typedWeight ?? (trendWeight ? num(trendWeight) : "");
    const height = typedHeight ?? (user?.height ? String(user.height) : "");
    const bodyFat = typedBodyFat ?? (recentBodyFat ? num(recentBodyFat.value) : "");

    const nutritionOn = useFeature("nutrition");
    const feedback = usePreferences().preferences.feedback;
    const checkInOn = feedback.weeklyCheckIn;
    const canPlan = nutritionOn && checkInOn;

    // What you really burn, and what you eat to now: the plan is only worth as much as the maintenance it starts from.
    useEffect(() => {
        if (!nutritionOn) return;
        const day = localToday();
        getExpenditure(day).then(e => setMeasured(e && e.quality !== "Formula" ? { kcal: e.kcal, quality: e.quality } : null)).catch(() => {});
        getTargets(day).then(thing => setCurrentKcal(thing.targets?.kcal ?? null)).catch(() => {});
    }, [nutritionOn]);

    function save(next: Partial<Saved>) {
        const merged = { ...saved, ...next };
        setSaved(merged);
        try { localStorage.setItem(STORE, JSON.stringify(merged)); } catch { /* a convenience only */ }
    }
    function pickGoal(goal: Goal) { save({ goal, rate: DEFAULT_RATE[goal] }); }
    function typeTarget(text: string) {
        setTarget(text);
        save({ target: parse(text) });
    }

    async function saveToProfile() {
        if (!user) return;
        setProfileSaving("busy");
        try {
            if (heightChanged) {
                await updateMe({
                    email: user.email, username: user.username, firstName: user.firstName, lastName: user.lastName,
                    weight: user.weight, height: h!, activeDays: user.activeDays, birthDate: user.birthDate,
                });
            }
            if (sexChanged) await updateSex(sex);
            setUser(await getMe());
            setPickedSex(null);
            setProfileSaving(null);
        } catch {
            setProfileSaving("failed");
        }
    }

    /** A new weigh-in: add it, and let the weight refill from the new trend. */
    function handleLogged(entry: BodyEntry) {
        setBody(prev => [...prev.filter(e => e.date !== entry.date), entry]);
        setWeight(null);
    }

    // Editing your plan: start from its target weight when this device has none.
    useEffect(() => {
        if (!canPlan || saved.target !== null) return;
        getWeeklyCheckIn().then(w => {
            const g = w.goal;
            if (g?.targetWeightKg && g.goal.toLowerCase() === saved.goal) setTarget(thing => thing || num(g.targetWeightKg!));
        }).catch(() => {});
    }, [canPlan]); // eslint-disable-line react-hooks/exhaustive-deps

    const sex = pickedSex ?? user?.sex ?? null;
    const recommendedProtein = saved.goal === "lose" ? 2.2 : 1.6;
    const proteinPerKg = saved.protein ?? recommendedProtein;
    const activeKey = activity ?? suggestedActivity;
    const activeLevel = ACTIVITY_LEVELS.find(a => a.key === activeKey)!;
    const w = parse(weight), h = parse(height), bf = parse(bodyFat);
    const plan = macroPlan({
        weightKg: w ?? 0,
        heightCm: h ?? 0,
        age: age ?? 0,
        sex: sex === "Male" ? "male" : sex === "Female" ? "female" : null,
        bodyFatPct: bf !== null && bf >= 3 && bf <= 70 ? bf : null,
        activity: activeKey,
        goal: saved.goal,
        ratePct: saved.rate,
        proteinPerKg,
        measuredKcal: measured?.kcal ?? null,
    });
    const sexChanged = !!user && sex !== (user.sex ?? null);
    const heightChanged = !!user && h !== null && h >= 50 && h <= 300 && h !== user.height;

    const missing = !w ? t("your weight") : !h ? t("your height") : !age ? t("your date of birth") : !plan ? t("your sex, or a body fat reading") : null;
    const macroRows = plan ? [
        { key: "protein", label: t("Protein"), grams: plan.macros.proteinG, kcalPerG: 4 },
        { key: "fat", label: t("Fat"), grams: plan.macros.fatG, kcalPerG: 9 },
        { key: "carbs", label: t("Carbs"), grams: plan.macros.carbsG, kcalPerG: 4 },
    ] : [];
    const shares = wholePercents(macroRows.map(r => r.grams * r.kcalPerG));

    const realKgPerWeek = plan ? (plan.capped ? ((plan.kcal - plan.maintenance) * 7) / KCAL_PER_KG : plan.kgPerWeek) : 0;
    const change = plan ? plan.kcal - plan.maintenance : 0;
    // With a measured maintenance the target already corrects for your trend: no second advice next to it.
    const check = plan && !measured && trendRate ? planCheck(realKgPerWeek, trendRate.kgPerWeek) : null;
    const staleWeight = weighInAge !== null && weighInAge > STALE_WEIGHT_DAYS;
    const showChart = plan && recentWeights.length >= 2 && !staleWeight;

    // ── Target weight (#193): from where the trend is today at the planned rate ──
    const targetKg = saved.goal === "maintain" ? null : parse(target);
    const targetError = targetKg !== null ? targetProblem(saved.goal, w, targetKg) : target.trim() ? t("Type a weight in kg.") : null;
    const targetWeeks = plan && w && targetKg !== null && !targetError ? weeksToTarget(w, realKgPerWeek, targetKg) : null;
    const arrival = targetWeeks !== null ? arrivalDate(new Date(), targetWeeks) : null;
    const targetHint = arrival && targetWeeks !== null
        ? t("Around {value}, in {value2} {value3}", { value: formatArrival(arrival), value2: Math.max(1, Math.round(targetWeeks)), value3: Math.round(targetWeeks) === 1 ? t("week") : t("weeks") })
        : t("Optional. Bloom moves you to maintenance once you're there.");

    // Only open by itself when a number is missing that the target can't do without.
    const youMissing = !!user && !plan;
    const showYouFields = editingYou || youMissing;

    return (
        <div className="insights-page tool-page">
            <PageHeader title={t("Macro calculator")} subtitle={t("A daily calorie and macro target, worked out from your own numbers")} />

            <div className="tool-body">
                <div className={`tool-peek${heroShown ? " away" : ""}`} aria-hidden>
                    <span>{plan ? `P ${plan.macros.proteinG} · F ${plan.macros.fatG} · C ${plan.macros.carbsG} g` : t("Daily target")}</span>
                    <b>{plan ? `${kcal(plan.kcal)} kcal` : "—"}</b>
                </div>
                <Card as="aside" className="tool-rail" aria-label={t("Your numbers and goal")}>
                    <div className="tool-you">
                        <div className="tool-you-head">
                            <span className="tool-group-label">{t("You")}</span>
                            {!youMissing && (
                                <Button variant="link" onClick={() => setEditingYou(e => !e)} aria-expanded={showYouFields}>{showYouFields ? t("Done") : t("Edit")}</Button>
                            )}
                        </div>
                        {!showYouFields ? (
                            <StatGrid stats={[
                                {
                                    label: t("Weight"), value: w ? num(w) : "—", unit: w ? "kg" : undefined, tone: staleWeight ? "warn" : undefined,
                                    note: staleWeight && lastWeighIn && weighInAge !== null ? <span title={t("Last weigh-in: {value}", { value: formatEntryDate(lastWeighIn.date) })}>{ago(weighInAge)}</span> : undefined,
                                    action: staleWeight ? <LogWeightButton onLogged={handleLogged} className="tool-you-log" /> : undefined,
                                },
                                { label: t("Height"), value: h ? num(h, 0) : "—", unit: h ? "cm" : undefined },
                                ...(bf !== null ? [{ label: t("Body fat"), value: num(bf), unit: "%" }] : []),
                                { label: t("Sex"), value: sex ?? "—" },
                                { label: t("Age"), value: age !== null ? age : "—" },
                            ]} />
                        ) : (
                            <div className="tool-you-fields">
                                <Field label={t("Weight")}><Input inputMode="decimal" value={weight} placeholder="0" suffix="kg" onChange={e => setWeight(e.target.value)} /></Field>
                                <Field label={t("Height")}><Input inputMode="numeric" value={height} placeholder="0" suffix="cm" onChange={e => setHeight(e.target.value)} /></Field>
                                <Field label={t("Body fat")} hint={t("Optional")}><Input inputMode="decimal" value={bodyFat} placeholder="—" suffix="%" onChange={e => setBodyFat(e.target.value)} /></Field>
                                <Field label={t("Sex")}>
                                    <Segmented label={t("Sex")} fill value={sex ?? ""} onChange={v => setPickedSex(v as Sex)}
                                        options={[{ value: "Male", label: t("Male") }, { value: "Female", label: t("Female") }]} />
                                </Field>
                            </div>
                        )}
                        {(sexChanged || heightChanged) && (
                            <div className="tool-you-save">
                                {profileSaving === "failed" && <span className="ui-field-hint error" role="alert">{t("Couldn't save. Try again.")}</span>}
                                <Button variant="link" busy={profileSaving === "busy"} onClick={saveToProfile}>{t("Save to profile")}</Button>
                            </div>
                        )}
                        {age === null && <p className="tool-hint">{t("Add your date of birth in your")}{" "}<Link to="/profile/body">{t("profile")}</Link>.</p>}
                    </div>

                    <div className="tool-field">
                        <span>{t("Goal")}</span>
                        <Segmented label={t("Goal")} fill value={saved.goal} onChange={pickGoal} options={GOALS} />
                    </div>

                    {saved.goal !== "maintain" && (
                        <div className="tool-field">
                            <span>{t("Rate")}{" "}<em>{t("per week")}</em></span>
                            <Segmented label={t("Rate per week")} fill className="two-line" value={String(saved.rate)} onChange={r => save({ rate: Number(r) })}
                                options={RATES[saved.goal].map(r => ({
                                    value: String(r),
                                    label: w ? <>{signed((w * (saved.goal === "lose" ? -r : r)) / 100, 1)} kg<small>{num(r, 2)}%</small></> : `${num(r, 2)}%`,
                                }))} />
                        </div>
                    )}

                    {saved.goal !== "maintain" && (
                        <Field label={t("Target weight")} error={targetError} hint={targetHint}>
                            <Input inputMode="decimal" value={target} placeholder="—" suffix="kg" onChange={e => typeTarget(e.target.value)} />
                        </Field>
                    )}

                    <div className="tool-field">
                        <span className="tool-label-hint">
                            {t("Protein")}{" "}<em>{t("g per kg")}</em>
                            <InfoHint title={t("Protein")} label={t("How much protein?")}>
                                <p>{t("1.4–2.0 g per kg covers muscle building for most people who lift (ISSN). In a deficit, around 2.2 g per kg helps keep muscle while you lose fat.")}</p>
                            </InfoHint>
                        </span>
                        <Segmented label={t("Protein per kg")} fill value={String(proteinPerKg)} onChange={p => save({ protein: Number(p) })}
                            options={PROTEIN_OPTIONS.map(p => ({ value: String(p), label: num(p), suggested: p === recommendedProtein }))} />
                    </div>

                    {!measured && (
                        <div className="tool-field">
                            <span>{t("Activity")}</span>
                            <ActivityPicker value={activeKey} suggested={suggestedActivity} onChange={k => setActivity(k as ActivityKey)}
                                options={ACTIVITY_LEVELS.map(a => ({ key: a.key, label: a.label, desc: ACTIVITY_DESC[a.key] }))} />
                        </div>
                    )}
                </Card>

                <div className="tool-main">
                    <div ref={hero}>
                    <Card as="section" className="tool-hero" aria-live="polite" aria-label={t("Daily target")}>
                        <div className="tool-hero-main">
                            <span className="tool-result-label">{t("Daily target")}</span>
                            {plan ? (
                                <>
                                    <p className="tool-result-value">{kcal(plan.kcal)}<span className="tool-result-range">kcal</span></p>
                                    <p className="tool-sum">
                                        <span className="tool-label-hint">
                                            {t("Maintenance {value}", { value: kcal(plan.maintenance) })}
                                            <InfoHint title={t("Maintenance")} label={t("How is maintenance worked out?")}>
                                                {measured ? (
                                                    <p>
                                                        {t("Measured from your food log and weight,")}{" "}{QUALITY[measured.quality] ?? t("an estimate")}{t(". The weekly check-in starts from the same number.")}
                                                    </p>
                                                ) : (
                                                    <p>
                                                        {t("Resting energy {value} kcal (", { value: kcal(plan.bmr) })}{plan.formula === "katch" ? t("Katch-McArdle, from your lean mass") : t("Mifflin-St Jeor, from weight, height, age and sex")}{t("), times {value} for {value2} activity.", { value: activityFactor(activeKey), value2: activeLevel.label.toLowerCase() })}
                                                    </p>
                                                )}
                                                <MethodLink to="expenditure" />
                                            </InfoHint>
                                        </span>
                                        {change !== 0 && <> {change < 0 ? "−" : "+"} {kcal(Math.abs(change))} {change < 0 ? t("deficit") : t("surplus")}</>}
                                        {realKgPerWeek !== 0 && <span className="tool-sum-rate">{" "}{t("· {value} kg a week", { value: signed(realKgPerWeek, 1) })}</span>}
                                        {arrival && targetKg !== null && <span className="tool-sum-rate">{" "}{t("· {value} kg by {value2}", { value: num(targetKg), value2: formatArrival(arrival) })}</span>}
                                    </p>
                                    {canPlan && currentKcal !== null && currentKcal !== plan.kcal && <p className="tool-muted">{t("Your target now is {value} kcal.", { value: kcal(currentKcal) })}</p>}
                                    {plan.capped && (
                                        <p className="tool-note">{saved.goal === "lose" ? t("That rate") : t("Your maintenance")}{" "}{t("would put you under 1.1 × your resting energy, so this is the lowest target Bloom gives.")}{" "}{saved.goal === "lose" ? t("Pick a slower rate.") : t("Days you didn't log in full can make it read too low.")}</p>
                                    )}
                                </>
                            ) : (
                                <>
                                    <p className="tool-result-value tool-result-empty">—</p>
                                    <p className="tool-muted">{t("Add {missing} to work out a target.", { missing: missing ?? "" })}</p>
                                </>
                            )}
                        </div>
                        {plan && canPlan && <UsePlanButton goal={saved.goal} rate={saved.rate} protein={proteinPerKg}
                            targetKg={targetError ? null : targetKg} disabled={!!targetError} />}
                    </Card>
                    </div>

                    <Card as="section" aria-label={t("Macros per day")}>
                        <CardHeader title={t("Macros per day")} action={<Segmented label={t("Meals a day")} size="sm" value={String(saved.meals)} onChange={m => save({ meals: Number(m) })}
                            options={MEALS.map(m => ({ value: String(m), label: t("{m} meals", { m }) }))} />} />
                        {plan ? (
                            <>
                                <ul className="macro-figures">
                                    {macroRows.map(r => (
                                        <li key={r.key} className={`macro-figure ${r.key}`}>
                                            <span className="macro-figure-name"><span className="macro-dot" aria-hidden />{r.label}</span>
                                            <b>{r.grams} g</b>
                                            <span>{t("{value} g a meal", { value: Math.round(r.grams / saved.meals) })}</span>
                                        </li>
                                    ))}
                                </ul>
                                <div className="macro-stack" role="img" aria-label={t("Share of calories: {shares}", { shares: macroRows.map((r, i) => `${r.label} ${shares[i]}%`).join(", ") })}>
                                    {macroRows.map((r, i) => (
                                        <span key={r.key} className={r.key} style={{ flexGrow: shares[i] }}>{shares[i] >= 8 ? `${shares[i]}%` : ""}</span>
                                    ))}
                                </div>
                                {plan.macros.lowCarb && <p className="tool-note">{t("Carbs end up under 2 g per kg at this target, which can make hard training feel heavy.")}</p>}
                            </>
                        ) : (
                            <p className="tool-muted">{t("Your protein, fat and carbs show up here.")}</p>
                        )}
                    </Card>

                    {plan && (
                        <Card as="section" aria-label={t("Plan against your weight")}>
                            <CardHeader title={t("Plan against your weight")} />
                            {check && !staleWeight && <p className={`tool-check ${check.tone}`}>{check.text}</p>}
                            {showChart ? (
                                <PlanChart points={recentWeights} kgPerWeek={realKgPerWeek} weeks={PROJECTION_WEEKS}
                                    targetKg={targetError ? null : targetKg} />
                            ) : (
                                <p className="tool-muted">
                                    {staleWeight
                                        ? t("No recent weigh-ins to compare with. Log your weight a few times a week and your trend shows up here.")
                                        : t("Weigh in a few times over the next weeks and your trend shows up here, next to the plan.")}
                                </p>
                            )}
                        </Card>
                    )}

                    {plan && feedback.expenditureEstimate && <WhatIfCard defaultIntake={Math.round(plan.kcal / 10) * 10} planKgPerWeek={realKgPerWeek} />}
                </div>
            </div>
        </div>
    );
}

export default MacroPage;
