import ActivityPicker from "./ActivityPicker.tsx";
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import type { BodyEntry } from "../../body/api.ts";
import type { LoggedWorkout } from "../../logbook/api.ts";
import type { Sex, User } from "../../auth/api.ts";
import { getMe, peekMe, updateSex } from "../../auth/api.ts";
import { getBody, peekBody, localToday, formatEntryDate } from "../../body/api.ts";
import { getLogs, peekLogs } from "../../logbook/api.ts";
import { buildSeries, dayIndex } from "../../insights/bodySeries.ts";
import {
    ACTIVITY_LEVELS, KCAL_PER_KG, activityFactor, activityFromSessions, ageInYears, weeklyRate, type ActivityKey, type Goal,
} from "../../../utils/bodyMath.ts";
import {
    DEFAULT_RATE, MACRO_STORE, PROTEIN_OPTIONS, RATES, arrivalDate, formatArrival, macroPlan, targetProblem, weeksToTarget,
} from "./macroPlan.ts";
import { getWeeklyCheckIn } from "../../food/api.ts";
import PlanChart from "./PlanChart.tsx";
import LogWeightButton from "../../body/LogWeightButton.tsx";
import InfoHint from "../../../components/general/InfoHint.tsx";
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
import { useFeature, usePreferences } from "../../../context/PreferencesContext.tsx";

const DAY = 86_400_000;
/** A body fat reading older than this isn't used for resting energy. */
const BODY_FAT_MAX_AGE_DAYS = 60;
/** A weigh-in older than this makes the weight, and so the target, stale. */
const STALE_WEIGHT_DAYS = 14;
/** How much weight history the plan chart shows. */
const HISTORY_DAYS = 56;
const STORE = MACRO_STORE;
const MEALS = [3, 4, 5];
/** How far ahead the plan looks: far enough to mean something, short enough that 7700 kcal/kg still holds. */
const PROJECTION_WEEKS = 12;

/** What each level means in training terms; matches how the suggestion is picked from logged sessions. */
const ACTIVITY_DESC: Record<ActivityKey, string> = {
    sedentary: "Desk job, little exercise",
    light: "Training 1–2 times a week",
    moderate: "Training 3–4 times a week",
    very: "Training 5+ times a week",
    extra: "Hard training and a physical job",
};

const GOALS: { value: Goal; label: string }[] = [
    { value: "lose", label: "Lose" },
    { value: "maintain", label: "Maintain" },
    { value: "gain", label: "Gain" },
];

const num = (n: number, d = 1) => n.toLocaleString("en-GB", { maximumFractionDigits: d });
const kcal = (n: number) => Math.round(n).toLocaleString("en-GB");
const signed = (n: number, d = 1) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${num(Math.abs(n), d)}`;
/** "3 wk ago", "5 mo ago", "2 y ago": how old a weigh-in is, short enough for one row. */
const ago = (days: number) => days < 60 ? `${Math.round(days / 7)} wk ago` : days < 730 ? `${Math.round(days / 30.4)} mo ago` : `${Math.floor(days / 365)} y ago`;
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
            ? { tone: "ok", text: "Your weight is holding steady, as planned." }
            : { tone: "off", text: `You're ${actual < 0 ? "losing" : "gaining"} ${num(Math.abs(actual), 2)} kg a week instead of holding. Try ${change} a day.` };
    }
    const ratio = actual / planned;
    if (ratio >= 0.6 && ratio <= 1.5) return { tone: "ok", text: "Your trend matches the plan. Keep going." };
    const word = planned < 0 ? "losing" : "gaining";
    const how = ratio < 0 ? `${planned < 0 ? "gaining" : "losing"} ${num(Math.abs(actual), 2)} kg a week` : `${word} ${num(Math.abs(actual), 2)} kg a week`;
    return { tone: "off", text: `You're ${how}, against ${num(Math.abs(planned), 2)} planned. Try ${change} a day, then check again in 2–3 weeks.` };
}

function MacroPage() {
    const [user, setUser] = useState<User | null>(() => peekMe() ?? null);
    const [body, setBody] = useState<BodyEntry[]>(() => peekBody() ?? []);
    const [logs, setLogs] = useState<LoggedWorkout[]>(() => peekLogs() ?? []);

    const [weight, setWeight] = useState("");
    const [height, setHeight] = useState("");
    const [bodyFat, setBodyFat] = useState("");
    const [activity, setActivity] = useState<ActivityKey | null>(null);
    const [saved, setSaved] = useState<Saved>(readSaved);
    const [target, setTarget] = useState(() => (saved.target ? num(saved.target) : ""));
    const [sexSaving, setSexSaving] = useState(false);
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
    const age = useMemo(() => {
        if (!user?.birthDate) return null;
        const [y, m, d] = user.birthDate.split("-").map(Number);
        const t = new Date();
        return ageInYears([y, m, d], [t.getFullYear(), t.getMonth() + 1, t.getDate()]);
    }, [user?.birthDate]);
    const sessions = useMemo(() => recentSessionsPerWeek(logs), [logs]);
    const suggestedActivity: ActivityKey = activityFromSessions(sessions ?? user?.activeDays ?? 0);

    // Prefill once the numbers arrive; what you type afterwards wins.
    useEffect(() => { if (!weight && trendWeight) setWeight(num(trendWeight)); }, [trendWeight]); // eslint-disable-line react-hooks/exhaustive-deps
    useEffect(() => { if (!height && user?.height) setHeight(String(user.height)); }, [user?.height]); // eslint-disable-line react-hooks/exhaustive-deps
    useEffect(() => { if (!bodyFat && recentBodyFat) setBodyFat(num(recentBodyFat.value)); }, [recentBodyFat]); // eslint-disable-line react-hooks/exhaustive-deps

    const nutritionOn = useFeature("nutrition");
    const checkInOn = usePreferences().preferences.feedback.weeklyCheckIn;
    const canPlan = nutritionOn && checkInOn;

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

    async function pickSex(sex: Sex) {
        setSexSaving(true);
        try {
            await updateSex(sex);
            setUser(u => (u ? { ...u, sex } : u));
        } finally {
            setSexSaving(false);
        }
    }

    /** A new weigh-in: add it, and let the weight refill from the new trend. */
    function handleLogged(entry: BodyEntry) {
        setBody(prev => [...prev.filter(e => e.date !== entry.date), entry]);
        setWeight("");
    }

    // Editing your plan: start from its target weight when this device has none.
    useEffect(() => {
        if (!canPlan || saved.target !== null) return;
        getWeeklyCheckIn().then(w => {
            const g = w.goal;
            if (g?.targetWeightKg && g.goal.toLowerCase() === saved.goal) setTarget(t => t || num(g.targetWeightKg!));
        }).catch(() => {});
    }, [canPlan]); // eslint-disable-line react-hooks/exhaustive-deps

    const sex = user?.sex ?? null;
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
    });

    const missing = !w ? "your weight" : !h ? "your height" : !age ? "your date of birth" : !plan ? "your sex, or a body fat reading" : null;
    const macroRows = plan ? [
        { key: "protein", label: "Protein", grams: plan.macros.proteinG, kcalPerG: 4 },
        { key: "fat", label: "Fat", grams: plan.macros.fatG, kcalPerG: 9 },
        { key: "carbs", label: "Carbs", grams: plan.macros.carbsG, kcalPerG: 4 },
    ] : [];
    const shares = wholePercents(macroRows.map(r => r.grams * r.kcalPerG));

    const realKgPerWeek = plan ? (plan.capped ? ((plan.kcal - plan.maintenance) * 7) / KCAL_PER_KG : plan.kgPerWeek) : 0;
    const change = plan ? plan.kcal - plan.maintenance : 0;
    const check = plan && trendRate ? planCheck(realKgPerWeek, trendRate.kgPerWeek) : null;
    const staleWeight = weighInAge !== null && weighInAge > STALE_WEIGHT_DAYS;
    const showChart = plan && recentWeights.length >= 2 && !staleWeight;

    // ── Target weight (#193): from where the trend is today at the planned rate ──
    const targetKg = saved.goal === "maintain" ? null : parse(target);
    const targetError = targetKg !== null ? targetProblem(saved.goal, w, targetKg) : target.trim() ? "Type a weight in kg." : null;
    const targetWeeks = plan && w && targetKg !== null && !targetError ? weeksToTarget(w, realKgPerWeek, targetKg) : null;
    const arrival = targetWeeks !== null ? arrivalDate(new Date(), targetWeeks) : null;
    const targetHint = arrival && targetWeeks !== null
        ? `Around ${formatArrival(arrival)}, in ${Math.max(1, Math.round(targetWeeks))} ${Math.round(targetWeeks) === 1 ? "week" : "weeks"}`
        : "Optional. Bloom moves you to maintenance once you're there.";

    const youMissing = !w || !h || !sex;
    // Opened because sex isn't set: stay open until "Done", so picking it doesn't
    // collapse the rail under your pointer. (Weight and height are prefilled.)
    if (user && !sex && !editingYou) setEditingYou(true);
    const showYouFields = editingYou || youMissing;

    return (
        <div className="insights-page tool-page">
            <PageHeader title="Macros" subtitle="A daily calorie and macro target, worked out from your own numbers" />

            <div className="tool-body">
                <div className="tool-peek" aria-hidden>
                    <span>{plan ? `P ${plan.macros.proteinG} · F ${plan.macros.fatG} · C ${plan.macros.carbsG} g` : "Daily target"}</span>
                    <b>{plan ? `${kcal(plan.kcal)} kcal` : "—"}</b>
                </div>
                <Card as="aside" className="tool-rail" aria-label="Your numbers and goal">
                    <div className="tool-you">
                        <div className="tool-you-head">
                            <span className="tool-group-label">You</span>
                            {!youMissing && (
                                <Button variant="link" onClick={() => setEditingYou(e => !e)} aria-expanded={showYouFields}>{showYouFields ? "Done" : "Edit"}</Button>
                            )}
                        </div>
                        {!showYouFields ? (
                            <StatGrid stats={[
                                {
                                    label: "Weight", value: w ? num(w) : "—", unit: w ? "kg" : undefined, tone: staleWeight ? "warn" : undefined,
                                    note: staleWeight && lastWeighIn && weighInAge !== null ? <span title={`Last weigh-in: ${formatEntryDate(lastWeighIn.date)}`}>{ago(weighInAge)}</span> : undefined,
                                    action: staleWeight ? <LogWeightButton onLogged={handleLogged} className="tool-you-log" /> : undefined,
                                },
                                { label: "Height", value: h ? num(h, 0) : "—", unit: h ? "cm" : undefined },
                                ...(bf !== null ? [{ label: "Body fat", value: num(bf), unit: "%" }] : []),
                                { label: "Sex", value: sex ?? "—" },
                                { label: "Age", value: age !== null ? age : "—" },
                            ]} />
                        ) : (
                            <div className="tool-you-fields">
                                <Field label="Weight"><Input inputMode="decimal" value={weight} placeholder="0" suffix="kg" onChange={e => setWeight(e.target.value)} /></Field>
                                <Field label="Height"><Input inputMode="numeric" value={height} placeholder="0" suffix="cm" onChange={e => setHeight(e.target.value)} /></Field>
                                <Field label="Body fat" hint="Optional"><Input inputMode="decimal" value={bodyFat} placeholder="—" suffix="%" onChange={e => setBodyFat(e.target.value)} /></Field>
                                <Field label="Sex">
                                    <Segmented label="Sex" fill value={sex ?? ""} onChange={v => v !== sex && !sexSaving && pickSex(v as Sex)}
                                        options={[{ value: "Male", label: "Male" }, { value: "Female", label: "Female" }]} />
                                </Field>
                            </div>
                        )}
                        {age === null && <p className="tool-hint">Add your date of birth in your <Link to="/profile/body">profile</Link>.</p>}
                    </div>

                    <div className="tool-field">
                        <span>Goal</span>
                        <div className="segmented tool-segmented" role="radiogroup" aria-label="Goal">
                            {GOALS.map(g => (
                                <button key={g.value} type="button" role="radio" aria-checked={saved.goal === g.value}
                                    className={`segmented-item${saved.goal === g.value ? " active" : ""}`} onClick={() => pickGoal(g.value)}>
                                    {g.label}
                                </button>
                            ))}
                        </div>
                    </div>

                    {saved.goal !== "maintain" && (
                        <div className="tool-field">
                            <span>Rate <em>per week</em></span>
                            <div className="segmented tool-segmented two-line" role="radiogroup" aria-label="Rate per week">
                                {RATES[saved.goal].map(r => (
                                    <button key={r} type="button" role="radio" aria-checked={saved.rate === r}
                                        className={`segmented-item${saved.rate === r ? " active" : ""}`} onClick={() => save({ rate: r })}>
                                        {w ? <>{signed((w * (saved.goal === "lose" ? -r : r)) / 100, 1)} kg<small>{num(r, 2)}%</small></> : `${num(r, 2)}%`}
                                    </button>
                                ))}
                            </div>
                        </div>
                    )}

                    {saved.goal !== "maintain" && (
                        <Field label="Target weight" error={targetError} hint={targetHint}>
                            <Input inputMode="decimal" value={target} placeholder="—" suffix="kg" onChange={e => typeTarget(e.target.value)} />
                        </Field>
                    )}

                    <div className="tool-field">
                        <span className="tool-label-hint">
                            Protein <em>g per kg</em>
                            <InfoHint title="Protein" label="How much protein?">
                                <p>1.4–2.0 g per kg covers muscle building for most people who lift (ISSN). In a deficit, around 2.2 g per kg helps keep muscle while you lose fat.</p>
                            </InfoHint>
                        </span>
                        <div className="segmented tool-segmented" role="radiogroup" aria-label="Protein per kg">
                            {PROTEIN_OPTIONS.map(p => (
                                <button key={p} type="button" role="radio" aria-checked={proteinPerKg === p}
                                    aria-description={p === recommendedProtein ? "Suggested" : undefined}
                                    className={`segmented-item${proteinPerKg === p ? " active" : ""}${p === recommendedProtein ? " suggested" : ""}`}
                                    onClick={() => save({ protein: p })}>
                                    {num(p)}
                                </button>
                            ))}
                        </div>
                        {w && <p className="tool-hint"><b>{Math.round(w * proteinPerKg)} g</b> a day</p>}
                    </div>

                    <div className="tool-field">
                        <span>Activity</span>
                        <ActivityPicker value={activeKey} suggested={suggestedActivity} onChange={k => setActivity(k as ActivityKey)}
                            options={ACTIVITY_LEVELS.map(a => ({ key: a.key, label: a.label, desc: ACTIVITY_DESC[a.key] }))} />
                    </div>
                </Card>

                <div className="tool-main">
                    <Card as="section" className="tool-hero" aria-live="polite" aria-label="Daily target">
                        <div className="tool-hero-main">
                            <span className="tool-result-label">Daily target</span>
                            {plan ? (
                                <>
                                    <p className="tool-result-value">{kcal(plan.kcal)}<span className="tool-result-range">kcal</span></p>
                                    <p className="tool-sum">
                                        <span className="tool-label-hint">
                                            Maintenance {kcal(plan.maintenance)}
                                            <InfoHint title="Maintenance" label="How is maintenance worked out?">
                                                <p>
                                                    Resting energy {kcal(plan.bmr)} kcal ({plan.formula === "katch" ? "Katch-McArdle, from your lean mass" : "Mifflin-St Jeor, from weight, height, age and sex"}),
                                                    times {activityFactor(activeKey)} for {activeLevel.label.toLowerCase()} activity.
                                                </p>
                                            </InfoHint>
                                        </span>
                                        {change !== 0 && <> {change < 0 ? "−" : "+"} {kcal(Math.abs(change))} {change < 0 ? "deficit" : "surplus"}</>}
                                        {realKgPerWeek !== 0 && <span className="tool-sum-rate"> · {signed(realKgPerWeek, 1)} kg a week</span>}
                                        {arrival && targetKg !== null && <span className="tool-sum-rate"> · {num(targetKg)} kg by {formatArrival(arrival)}</span>}
                                    </p>
                                    {plan.capped && (
                                        <p className="tool-note">That rate would put you under 1.1 × your resting energy, so this is the lowest target Bloom gives. Pick a slower rate.</p>
                                    )}
                                </>
                            ) : (
                                <>
                                    <p className="tool-result-value tool-result-empty">—</p>
                                    <p className="tool-muted">Add {missing} to work out a target.</p>
                                </>
                            )}
                        </div>
                        {plan && canPlan && <UsePlanButton goal={saved.goal} rate={saved.rate} protein={proteinPerKg}
                            targetKg={targetError ? null : targetKg} disabled={!!targetError} />}
                    </Card>

                    <Card as="section" aria-label="Macros per day">
                        <CardHeader title="Macros per day" action={<div className="segmented segmented-sm" role="radiogroup" aria-label="Meals a day">
                                {MEALS.map(m => (
                                    <button key={m} type="button" role="radio" aria-checked={saved.meals === m}
                                        className={`segmented-item${saved.meals === m ? " active" : ""}`} onClick={() => save({ meals: m })}>
                                        {m} meals
                                    </button>
                                ))}
                            </div>} />
                        {plan ? (
                            <>
                                <ul className="macro-figures">
                                    {macroRows.map(r => (
                                        <li key={r.key} className={`macro-figure ${r.key}`}>
                                            <span className="macro-figure-name"><span className="macro-dot" aria-hidden />{r.label}</span>
                                            <b>{r.grams} g</b>
                                            <span>{Math.round(r.grams / saved.meals)} g a meal</span>
                                        </li>
                                    ))}
                                </ul>
                                <div className="macro-stack" role="img" aria-label={`Share of calories: ${macroRows.map((r, i) => `${r.label} ${shares[i]}%`).join(", ")}`}>
                                    {macroRows.map((r, i) => (
                                        <span key={r.key} className={r.key} style={{ flexGrow: shares[i] }}>{shares[i] >= 8 ? `${shares[i]}%` : ""}</span>
                                    ))}
                                </div>
                                {plan.macros.lowCarb && <p className="tool-note">Carbs end up under 2 g per kg at this target, which can make hard training feel heavy.</p>}
                            </>
                        ) : (
                            <p className="tool-muted">Your protein, fat and carbs show up here.</p>
                        )}
                    </Card>

                    {plan && (
                        <Card as="section" aria-label="Plan against your weight">
                            <CardHeader title="Plan against your weight" />
                            {check && !staleWeight && <p className={`tool-check ${check.tone}`}>{check.text}</p>}
                            {showChart ? (
                                <PlanChart points={recentWeights} kgPerWeek={realKgPerWeek} weeks={PROJECTION_WEEKS}
                                    targetKg={targetError ? null : targetKg} />
                            ) : (
                                <p className="tool-muted">
                                    {staleWeight
                                        ? "No recent weigh-ins to compare with. Log your weight a few times a week and your trend shows up here."
                                        : "Weigh in a few times over the next weeks and your trend shows up here, next to the plan."}
                                </p>
                            )}
                        </Card>
                    )}
                </div>
            </div>
        </div>
    );
}

export default MacroPage;
