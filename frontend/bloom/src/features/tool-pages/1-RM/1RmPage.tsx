import { useEffect, useMemo, useRef, useState } from "react";
import type { LoggedWorkout } from "../../logbook/api.ts";
import { getLogs, peekLogs } from "../../logbook/api.ts";
import { searchExercises, peekExercises, type Exercise } from "../../exercises/api.ts";
import {
    MAX_REPS, RELIABLE_REPS, estimateOneRepMax, repsToFailure, round1, roundDownToStep, weightForReps,
} from "../../../utils/bodyMath.ts";
import { liftHistories, RECENT_DAYS, type BestSet } from "./liftHistory.ts";
import LiftPicker, { type LiftOption } from "./LiftPicker.tsx";
import E1rmChart, { type RangeKey } from "./E1rmChart.tsx";
import StepInput from "../StepInput.tsx";
import InfoHint from "../../../components/general/InfoHint.tsx";
import MethodLink from "../../methods/MethodLink.tsx";
import "../../../assets/css/insights-shared.css";
import "../../../assets/css/tools-shared.css";
import "../tool-pages.css";
import CardHeader from "../../../components/ui/CardHeader.tsx";
import PageHeader from "../../../components/ui/PageHeader.tsx";
import Card from "../../../components/ui/Card.tsx";
import Button from "../../../components/ui/Button.tsx";
import StatGrid from "../../../components/ui/StatGrid.tsx";
import Segmented from "../../../components/general/Segmented.tsx";
import { locale } from "../../../i18n/index.ts";
import {t} from "../../../i18n/index.ts";

const TABLE_REPS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12];
/** Rows most people rarely plan for: still shown, but quieter. */
const LOW_REP_ROWS = 2;
const TABLE_RIR = [0, 1, 2, 3];
const RIR_CHOICES = [0, 1, 2, 3, 4];
const STEPS = [2.5, 1.25] as const;
type Step = (typeof STEPS)[number];
const STEP_KEY = "bloom.1rm.step";

const fmtKg = (n: number) => `${round1(n).toLocaleString("en-GB")} kg`;
const fmtStep = (n: number) => n.toLocaleString("en-GB", { maximumFractionDigits: 2 });
const fmtDate = (d: string) => new Date(d).toLocaleDateString(locale(), { day: "numeric", month: "short", year: "numeric" });
const fmtShortDate = (d: string) => new Date(d).toLocaleDateString(locale(), { day: "numeric", month: "short" });
const fmtSet = (s: BestSet) => `${round1(s.weightKg)} kg × ${s.reps}${s.rir ? ` @ ${s.rir} RIR` : ""}`;

/** Parses a number field; empty or junk is null so the result can say what's missing. */
const num = (v: string) => (v.trim() === "" || !Number.isFinite(Number(v.replace(",", "."))) ? null : Number(v.replace(",", ".")));

function readStep(): Step {
    try { return Number(localStorage.getItem(STEP_KEY)) === 1.25 ? 1.25 : 2.5; } catch { return 2.5; }
}

function OneRepMaxPage() {
    const [logs, setLogs] = useState<LoggedWorkout[]>(() => peekLogs() ?? []);
    const [exercises, setExercises] = useState<Record<string, Exercise>>(
        () => Object.fromEntries((peekExercises() ?? []).map(e => [e.id, e])),
    );
    const [exerciseId, setExerciseId] = useState("");
    const [weight, setWeight] = useState("");
    const [reps, setReps] = useState("");
    const [rir, setRir] = useState(0);
    const [step, setStep] = useState<Step>(readStep);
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
    const [hover, setHover] = useState<{ row: number; col: number } | null>(null);

    useEffect(() => {
        Promise.all([getLogs(), searchExercises()])
            .then(([l, e]) => { setLogs(l); setExercises(Object.fromEntries(e.map(x => [x.id, x]))); })
            .catch(() => { /* the calculator works without history */ });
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

    function changeStep(s: Step) {
        setStep(s);
        try { localStorage.setItem(STEP_KEY, String(s)); } catch { /* per-viewer convenience only */ }
    }

    const w = num(weight), r = num(reps);
    const validInput = w !== null && r !== null && w > 0 && r >= 1 && Number.isInteger(r);
    const est = validInput ? estimateOneRepMax(w, r, rir) : null;
    const toFailure = validInput ? repsToFailure(r, rir) : null;
    const oneRm = est?.estimate ?? null;
    const halfRange = est ? (est.high - est.low) / 2 : 0;
    const newBest = est && history && est.estimate > history.allTime.e1rm + 0.05 ? est.estimate - history.allTime.e1rm : null;
    const same = (a: number, b: number) => Math.abs(a - b) < 0.05;
    // Your records, when they say something the estimate above them doesn't already.
    const bests = history ? [
        { label: t("Recent best"), e1rm: history.recent.e1rm, note: t("Last {value} weeks · {value2}", { value: RECENT_DAYS / 7, value2: fmtSet(history.recent) }) },
        { label: t("All-time best"), e1rm: history.allTime.e1rm, note: `${fmtSet(history.allTime)}, ${fmtDate(history.allTime.date)}` },
    ].filter((b, i) => !(oneRm !== null && same(b.e1rm, oneRm)) && !(i === 0 && same(b.e1rm, history.allTime.e1rm)))
        .map(b => ({ label: b.label, value: fmtKg(b.e1rm), note: b.note })) : [];
    const liftName = history ? nameOf(history.exerciseId) : null;
    const suggestion = !exerciseId && !validInput ? histories[0] ?? null : null;

    return (
        <div className="insights-page tool-page">
            <PageHeader title={t("1RM calculator")} subtitle={t("Estimate your max from a set, and see what to lift for any rep count")} />

            <div className="tool-body">
                <div className={`tool-peek overlay${heroGone ? " shown" : ""}`} aria-hidden>
                    <span>{t("Estimated 1RM")}{liftName ? ` · ${liftName}` : ""}</span>
                    <b>{est ? fmtKg(est.estimate) : "—"}</b>
                </div>
                <Card as="aside" className="tool-rail" aria-label={t("Your set")}>
                    <div className="tool-field">
                        <span>{t("Exercise")}{" "}<em>{t("optional")}</em></span>
                        <LiftPicker options={options} value={exerciseId} onChange={pickExercise} />
                        {history && (
                            <p className="tool-hint">
                                {t("Filled in from your best set in the last {value} weeks:", { value: RECENT_DAYS / 7 })}{" "}<b>{fmtSet(history.recent)}</b>, {fmtDate(history.recent.date)}.
                            </p>
                        )}
                    </div>
                    <div className="tool-field-row">
                        <label className="tool-field">
                            <span>{t("Weight")}</span>
                            <StepInput label={t("Weight in kg")} unit="kg" decimal step={step} value={weight} onChange={setWeight} />
                        </label>
                        <label className="tool-field">
                            <span>{t("Reps")}</span>
                            <StepInput label={t("Reps")} step={1} min={1} max={30} value={reps} onChange={setReps} />
                        </label>
                    </div>
                    <div className="tool-field">
                        <span className="tool-label-hint">
                            {t("Reps in reserve")}
                            <InfoHint title={t("Reps in reserve")} label={t("What does RIR mean?")}>
                                <p>{t("How many more reps you could have done. 0 means you went to failure.")}</p>
                            </InfoHint>
                        </span>
                        <Segmented label={t("Reps in reserve")} fill value={String(rir)} onChange={x => setRir(Number(x))}
                            options={RIR_CHOICES.map(x => ({ value: String(x), label: x === 0 ? t("Failure") : x === 4 ? "4+" : String(x) }))} />
                    </div>
                </Card>

                <div className="tool-main">
                    <div ref={hero}>
                    <Card as="section" className="tool-hero" aria-live="polite" aria-label={t("Estimated one rep max")}>
                        <div className="tool-hero-main">
                            <span className="tool-result-label tool-label-hint">
                                {t("Estimated 1RM")}{liftName ? ` · ${liftName}` : ""}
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
                                <p className="tool-muted">
                                    {!validInput
                                        ? t("Enter a weight and the reps you did.")
                                        : t("More than {MAX_REPS} reps to failure can't give a useful estimate. Use a heavier set.", { MAX_REPS })}
                                </p>
                            )}
                            {est?.reliability === "exact" && <p className="tool-muted">{t("A single rep to failure is your max.")}</p>}
                            {est?.reliability === "rough" && (
                                <p className="tool-note">{t("Above {RELIABLE_REPS} reps to failure the estimate gets rough. Sets of 3–8 reps give the best one.", { RELIABLE_REPS })}</p>
                            )}
                            {history?.rough && (
                                <p className="tool-note">{t("You only log this lift above {RELIABLE_REPS} reps, so every estimate for it is rough.", { RELIABLE_REPS })}</p>
                            )}
                        </div>
                        {bests.length > 0 && <div className="tool-hero-stats"><StatGrid stats={bests} /></div>}
                    </Card>
                    </div>

                    {history && history.sessions.length >= 2 && (
                        <Card as="section" aria-label={t("{liftName} estimated 1RM over time", { liftName: liftName ?? "" })}>
                            <CardHeader title={t("Estimated 1RM over time")} />
                            <E1rmChart sessions={history.sessions} range={range} name={liftName ?? t("This lift")} onRange={setRange} />
                        </Card>
                    )}

                    <Card as="section" className="tool-table-panel" aria-label={t("What to lift")}>
                        <CardHeader title={t("What to lift")} subtitle={<>{t("For a set of so many reps, leaving so many in reserve. Rounded down to {value} kg.", { value: fmtStep(step) })}</>} action={<Segmented label={t("Round to")} size="sm" value={String(step)} onChange={s => changeStep(Number(s) as Step)}
                                options={STEPS.map(s => ({ value: String(s), label: `${fmtStep(s)} kg` }))} />} />
                        {oneRm ? (
                            <div className="tool-table-scroll" tabIndex={0} role="region" aria-label={t("Weight per rep count")}>
                                <table className="history-table tool-table" onPointerLeave={() => setHover(null)}>
                                    <thead>
                                        <tr>
                                            <th>{t("Reps")}</th>
                                            {TABLE_RIR.map((x, c) => (
                                                <th key={x} className={`num${hover?.col === c ? " cross" : ""}`}>
                                                    {x === 0 ? t("To failure") : t("{x} RIR", { x })}
                                                </th>
                                            ))}
                                            <th className="num pct" title={t("The to-failure weight as a share of your 1RM")}>{t("% 1RM")}</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {TABLE_REPS.map((reps, row) => (
                                            <tr key={reps} className={[hover?.row === row && "cross", row < LOW_REP_ROWS && "low"].filter(Boolean).join(" ") || undefined}>
                                                <td>{reps}</td>
                                                {TABLE_RIR.map((x, c) => {
                                                    const kg = weightForReps(oneRm, reps, x);
                                                    const current = validInput && reps === r && x === rir;
                                                    const cls = ["num", current && "current", hover?.col === c && "cross", hover?.row === row && hover?.col === c && "hit"].filter(Boolean).join(" ");
                                                    const rounded = roundDownToStep(kg, step);
                                                    return (
                                                        <td key={x} className={cls} onPointerEnter={() => setHover({ row, col: c })}
                                                            title={rounded < kg - 0.01 ? t("{value} kg, rounded down", { value: round1(kg) }) : undefined}>
                                                            {kg > 0 ? fmtStep(rounded) : "—"}
                                                        </td>
                                                    );
                                                })}
                                                <td className="num pct">{Math.round(weightForReps(100, reps, 0))}%</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        ) : (
                            <p className="tool-muted">{t("Enter a set to see the weight for any rep count.")}</p>
                        )}
                    </Card>

                </div>
            </div>
        </div>
    );
}

export default OneRepMaxPage;
