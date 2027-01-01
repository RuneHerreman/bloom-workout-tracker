import Field, { FieldGrid } from "../../../components/ui/Field.tsx";
import { useEffect, useMemo, useRef, useState } from "react";
import type { LoggedWorkout } from "../../logbook/api.ts";
import { getLogs, peekLogs } from "../../logbook/api.ts";
import { searchExercises, peekExercises, type Exercise } from "../../exercises/api.ts";
import {
    MAX_REPS, RELIABLE_REPS, estimateOneRepMax, repsToFailure, round1,
} from "../../../utils/bodyMath.ts";
import { liftHistories, type BestSet } from "./liftHistory.ts";
import LiftPicker, { type LiftOption } from "./LiftPicker.tsx";
import E1rmChart from "./E1rmChart.tsx";
import { RANGES, type RangeKey } from "./ranges.ts";
import NextSet from "./NextSet.tsx";
import { useLiftLevel } from "../../levels/useLiftLevel.ts";
import { LEVEL_NAMES, levelOf } from "../../levels/level.ts";
import StepInput from "../StepInput.tsx";
import InfoHint from "../../../components/general/InfoHint.tsx";
import MethodLink from "../../methods/MethodLink.tsx";
import "../../../assets/css/insights-shared.css";
import "../../../assets/css/tools-shared.css";
import "../tool-pages.css";
import CardHeader from "../../../components/ui/CardHeader.tsx";
import Card from "../../../components/ui/Card.tsx";
import Button from "../../../components/ui/Button.tsx";
import StatGrid, { type Stat } from "../../../components/ui/StatGrid.tsx";
import Segmented from "../../../components/general/Segmented.tsx";
import { locale } from "../../../i18n/index.ts";
import {t} from "../../../i18n/index.ts";

const RIR_CHOICES = [0, 1, 2, 3, 4];

const fmtKg = (n: number) => `${round1(n).toLocaleString("en-GB")} kg`;
const fmtDate = (d: string) => new Date(d).toLocaleDateString(locale(), { day: "numeric", month: "short", year: "numeric" });
const fmtShortDate = (d: string) => new Date(d).toLocaleDateString(locale(), { day: "numeric", month: "short" });
const fmtSet = (s: BestSet) => `${round1(s.weightKg)} kg × ${s.reps}${s.rir ? ` @ ${s.rir} RIR` : ""}`;

/** Parses a number field; empty or junk is null so the result can say what's missing. */
const num = (v: string) => (v.trim() === "" || !Number.isFinite(Number(v.replace(",", "."))) ? null : Number(v.replace(",", ".")));

function OneRepMaxCalculator() {
    const [logs, setLogs] = useState<LoggedWorkout[]>(() => peekLogs() ?? []);
    const [exercises, setExercises] = useState<Record<string, Exercise>>(
        () => Object.fromEntries((peekExercises() ?? []).map(e => [e.id, e])),
    );
    /** Whether the log is in, or couldn't be had. Until then the page stands there at its final size, with grey for the numbers. */
    const [ready, setReady] = useState(() => !!(peekLogs() && peekExercises()));
    const [exerciseId, setExerciseId] = useState("");
    const [weight, setWeight] = useState("");
    const [reps, setReps] = useState("");
    const [rir, setRir] = useState(0);
    const [range, setRange] = useState<RangeKey>("6m");
    /** The pinned answer only shows once the real one has scrolled off the top. */
    const hero = useRef<HTMLDivElement>(null);
    const [heroGone, setHeroGone] = useState(false);
    useEffect(() => {
        if (!hero.current) return;
        const io = new IntersectionObserver(([e]) => setHeroGone(!e.isIntersecting && e.boundingClientRect.top < 0));
        io.observe(hero.current);
        return () => io.disconnect();
    }, []);

    useEffect(() => {
        Promise.all([getLogs(), searchExercises()])
            .then(([l, e]) => { setLogs(l); setExercises(Object.fromEntries(e.map(x => [x.id, x]))); })
            .catch(() => { /* the calculator works without history */ })
            .finally(() => setReady(true));
    }, []);

    const histories = useMemo(
        () => liftHistories(logs).filter(h => exercises[h.exerciseId]?.type !== "Cardio"),
        [logs, exercises],
    );
    const history = histories.find(h => h.exerciseId === exerciseId) ?? null;
    const nameOf = (id: string) => exercises[id]?.name ?? t("Unknown exercise");
    const options: LiftOption[] = useMemo(() => histories.map(h => ({
        id: h.exerciseId,
        name: exercises[h.exerciseId]?.name ?? t("Unknown exercise"),
        e1rm: h.sessions.at(-1)?.e1rm ?? h.recent.e1rm,
        lastDate: h.lastDate,
        rough: h.rough,
    })), [histories, exercises]);

    function pickExercise(id: string) {
        setExerciseId(id);
        const h = histories.find(x => x.exerciseId === id);
        if (!h) return;
        setWeight(String(round1(h.recent.weightKg)));
        setReps(String(h.recent.reps));
        setRir(Math.min(4, h.recent.rir ?? 0));
    }

    // Opens on your last lift; clearing it or typing your own set wins from then on.
    const [started, setStarted] = useState(false);
    if (!started && histories.length > 0 && Object.keys(exercises).length > 0) {
        setStarted(true);
        if (!exerciseId && !weight && !reps) pickExercise(histories[0].exerciseId);
    }

    const w = num(weight), r = num(reps);
    const validInput = w !== null && r !== null && w > 0 && r >= 1 && Number.isInteger(r);
    const waiting = !ready && !validInput;
    const est = waiting ? estimateOneRepMax(70, 8, 2) : validInput ? estimateOneRepMax(w, r, rir) : null;
    const toFailure = validInput ? repsToFailure(r, rir) : null;
    const oneRm = est?.estimate ?? null;
    const halfRange = est ? (est.high - est.low) / 2 : 0;
    const newBest = est && history && est.estimate > history.allTime.e1rm + 0.05 ? est.estimate - history.allTime.e1rm : null;
    const same = (a: number, b: number) => Math.abs(a - b) < 0.05;
    // Your records, when they say something the estimate above them doesn't already.
    const bests = history ? [
        { label: t("Recent best"), e1rm: history.recent.e1rm, note: `${fmtSet(history.recent)}, ${fmtShortDate(history.recent.date)}` },
        { label: t("All-time best"), e1rm: history.allTime.e1rm, note: `${fmtSet(history.allTime)}, ${fmtDate(history.allTime.date)}` },
    ].filter((b, i) => !(oneRm !== null && same(b.e1rm, oneRm)) && !(i === 0 && same(b.e1rm, history.allTime.e1rm)))
        .map(b => ({ label: b.label, value: round1(b.e1rm).toLocaleString("en-GB"), unit: "kg", note: b.note })) : [];
    const level = useLiftLevel(exerciseId);
    const at = level.state === "ready" ? levelOf(level.pr.heaviestKg, level.standards) : null;
    const stats: Stat[] = waiting ? [{ label: t("All-time best"), value: "100", unit: "kg", note: "100 kg × 1" }] : [...bests, ...(level.state === "ready" && at !== null ? [{
        label: t("Strength level"), value: LEVEL_NAMES[at],
        note: at < 4 ? t("{gap} to {level}", { gap: fmtKg(level.standards.cuts[at]! - level.pr.heaviestKg), level: LEVEL_NAMES[at + 1]! }) : t("From your PR"),
    }] : [])];
    const liftName = history ? nameOf(history.exerciseId) : null;
    const suggestion = !exerciseId && !validInput ? histories[0] ?? null : null;

    const fromLog = history && w !== null && same(w, history.recent.weightKg) && r === history.recent.reps && rir === Math.min(4, history.recent.rir ?? 0);

    return (
        <div className={`page-body tool-body lift-body${waiting ? " tool-waiting" : ""}`} aria-busy={waiting}>
            <div className={`tool-peek overlay${heroGone ? " shown" : ""}`} aria-hidden>
                <span>{t("Estimated 1RM")}{liftName ? ` · ${liftName}` : ""}</span>
                <b>{est && !waiting ? fmtKg(est.estimate) : "—"}</b>
            </div>
            <Card as="section" aria-label={t("A set you did")}>
                <CardHeader title={t("A set you did")} />
                <Field label={t("Exercise")} hint={waiting ? "\u00a0" : fromLog ? t("Your best recent set, {date}", { date: fmtShortDate(history.recent.date) }) : undefined}>
                    <LiftPicker options={options} waiting={waiting} value={exerciseId} onChange={pickExercise} />
                </Field>
                <FieldGrid>
                    <Field label={t("Weight")}>
                        <StepInput label={t("Weight in kg")} unit="kg" decimal step={2.5} value={weight} onChange={setWeight} />
                    </Field>
                    <Field label={t("Reps")}>
                        <StepInput label={t("Reps")} step={1} min={1} max={30} value={reps} onChange={setReps} />
                    </Field>
                </FieldGrid>
                <Field label={t("Reps in reserve")} info={t("How many more reps you could have done. 0 means you went to failure.")}>
                    <Segmented label={t("Reps in reserve")} fill value={waiting ? "" : String(rir)} onChange={x => setRir(Number(x))}
                        options={RIR_CHOICES.map(x => ({ value: String(x), label: x === 0 ? t("Failure") : x === 4 ? "4+" : String(x) }))} />
                </Field>

                <div ref={hero} inert={waiting} className="tool-hero-main" role="group" aria-live="polite" aria-label={t("Estimated one rep max")}>
                    <span className="tool-result-label tool-label-hint">
                        {t("Estimated 1RM")}
                        {est && est.reliability !== "exact" && (
                            <InfoHint title={t("How it's worked out")} label={t("How is this estimated?")}>
                                <p>{t("The average of two standard formulas: Epley gives {value} kg and Brzycki {value2} kg for this set. The ± is how far apart they are.", { value: round1(est.epley), value2: round1(est.brzycki) })}</p>
                                {rir > 0 && <p>{t("With {rir} in reserve, it counts as {toFailure} reps to failure.", { rir, toFailure: toFailure ?? "" })}</p>}
                                <MethodLink to="one-rep-max" />
                            </InfoHint>
                        )}
                    </span>
                    {est ? (
                        <p className="tool-result-value">
                            {fmtKg(est.estimate)}
                            {est.reliability !== "exact" && halfRange >= 0.5 && <span className="tool-result-range">± {round1(halfRange)}</span>}
                        </p>
                    ) : (
                        <p className="tool-result-value tool-result-empty">—</p>
                    )}
                    {newBest !== null && <p className="tool-new-best">{t("A new best: {value} kg over your record, if you hit it.", { value: round1(newBest) })}</p>}
                    {!est && suggestion && (
                        <div>
                            <Button variant="soft" onClick={() => pickExercise(suggestion.exerciseId)}>
                                {t("Use {value}, {value2}", { value: nameOf(suggestion.exerciseId), value2: fmtShortDate(suggestion.recent.date) })}
                            </Button>
                        </div>
                    )}
                    {!est && !suggestion && (
                        <p className="ui-field-hint">
                            {!validInput
                                ? t("Enter a weight and the reps you did.")
                                : t("More than {MAX_REPS} reps to failure can't give a useful estimate. Use a heavier set.", { MAX_REPS })}
                        </p>
                    )}
                    {est?.reliability === "rough" && (
                        <p className="tool-note">{t("Above {RELIABLE_REPS} reps to failure the estimate gets rough. Sets of 3–8 reps give the best one.", { RELIABLE_REPS })}</p>
                    )}
                    {history?.rough && est?.reliability !== "rough" && (
                        <p className="tool-note">{t("You only log this lift above {RELIABLE_REPS} reps, so every estimate for it is rough.", { RELIABLE_REPS })}</p>
                    )}
                </div>
                {stats.length > 0 && <StatGrid stats={stats} />}
            </Card>

            <NextSet oneRmKg={oneRm} exerciseId={exerciseId} name={waiting ? "Bench Press" : liftName} bodyweight={!!exercises[exerciseId]?.bodyweightShare} />

            {(waiting || (history && history.sessions.length >= 2)) && (
                <Card as="section" className="lift-trend" aria-label={t("{liftName} estimated 1RM over time", { liftName: liftName ?? "" })}>
                    <CardHeader title={t("1RM over time")} action={
                        <Segmented label={t("Range")} size="sm" options={RANGES.map(x => ({ value: x.key, label: x.label }))} value={range} onChange={setRange} />
                    } />
                    <E1rmChart lift={history && { sessions: history.sessions, range, name: liftName ?? t("This lift") }} />
                </Card>
            )}
        </div>
    );
}

export default OneRepMaxCalculator;
