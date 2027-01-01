import type { GetSessionPlanOutput, SessionPlanSetData } from "../templates/api.ts";
import { adviceLines } from "../logbook/suggestions.ts";
import { displayDuration } from "../../utils/workoutUtils.ts";
import InjuryFlag from "../injuries/InjuryFlag.tsx";
import type { InjuryFlagData } from "../injuries/useInjuryFlags.ts";
import { t } from "../../i18n/index.ts";
import "../logbook/log-read.css";

const weightText = (n: number) => Number.isInteger(n) ? String(n) : String(Math.round(n * 100) / 100);

const unitText = (unit: string) => unit.toLowerCase();

/** A cardio set: "2 km · 10m 0s". */
function cardioText(set: SessionPlanSetData): string {
    return [set.distance != null ? `${weightText(set.distance)} ${/^mi/i.test(set.distanceUnit ?? "") ? "mi" : /^meters$/i.test(set.distanceUnit ?? "") ? "m" : "km"}` : null,
        set.duration ? displayDuration(set.duration) : null].filter(Boolean).join(" · ") || "—";
}

/** Sets in a row that read the same: one line, "3 × 6  62.5 kg". */
interface SetRun { first: SessionPlanSetData; count: number; }

function runs(sets: SessionPlanSetData[]): SetRun[] {
    const out: SetRun[] = [];
    for (const set of sets) {
        const last = out.at(-1)?.first;
        const same = last && last.marker === set.marker && last.type === set.type && last.reps === set.reps && last.weight === set.weight
            && last.rir === set.rir && last.duration === set.duration && last.distance === set.distance;
        if (same) out[out.length - 1].count++;
        else out.push({ first: set, count: 1 });
    }
    return out;
}

const MARKER: Record<string, { short: string; cls: string; title: string }> = {
    WarmUp: { short: "W", cls: "marker-w", title: t("Warm-up") },
    DropSet: { short: "D", cls: "marker-d", title: t("Drop set") },
    Failure: { short: "F", cls: "marker-f", title: t("To failure") },
    Recovery: { short: "R", cls: "marker-r", title: t("Recovery") },
    CoolDown: { short: "C", cls: "marker-c", title: t("Cool-down") },
};

/** One chip's two parts: the weight to load (bold) and how many reps (muted): "70 kg" "3 × 6", "80 kg" "× 6". */
function chipText({ first, count }: SetRun, unit: string): { main: string; side: string } {
    if (first.type === "Cardio") return { main: cardioText(first), side: count > 1 ? `× ${count}` : "" };
    const reps = first.reps != null ? String(first.reps) : "—";
    const sets = count > 1 ? `${count} × ${reps}` : `× ${reps}`;
    if (first.weight == null) return { main: count > 1 ? `${count} × ${reps}` : reps, side: t("reps") };
    return { main: `${weightText(first.weight)} ${unit}`, side: sets };
}

/**
 * A session plan to read in the gym (#89), in the compact view's shape (the logbook's and templates'): one line per
 * exercise, its sets as chips, warm-ups marked W, identical sets folded into one ("70 kg 3 × 6"). The RIR sits beside
 * the name when every working set shares it. The numbers come from the server; this only shows them.
 */
function SessionPlanList({ plan, injuries }: { plan: GetSessionPlanOutput; injuries?: ReadonlyMap<string, InjuryFlagData> }) {
    const notes = plan.advice ? adviceLines(plan.advice) : [];
    return (
        <div className="plan-list">
            {notes.length > 0 && <p className="ui-panel plan-note">{notes[0]}</p>}
            <ol className="plan-exercises">
                {plan.exercises.map(ex => {
                    const unit = unitText(ex.weightUnit);
                    const working = ex.sets.filter(s => s.marker !== "WarmUp");
                    const rirs = [...new Set(working.map(s => s.rir).filter(r => r != null))];
                    const headerRir = rirs.length === 1 ? rirs[0] : null;
                    return (
                        <li key={`${ex.order}-${ex.exerciseId}`} className="plan-exercise">
                            <div className="plan-exercise-head">
                                <span className="plan-exercise-name">{ex.name}</span>
                                {headerRir != null && <span className="plan-rir">{t("RIR {value}", { value: headerRir })}</span>}
                            </div>
                            <InjuryFlag flag={injuries?.get(ex.exerciseId)} name={ex.name} />
                            <ul className="plan-chips" aria-label={t("{name} sets", { name: ex.name })}>
                                {runs(ex.sets).map(run => {
                                    const m = run.first.marker ? MARKER[run.first.marker] : undefined;
                                    const { main, side } = chipText(run, unit);
                                    return (
                                        <li key={run.first.order} className={`log-read-set${m ? ` ${m.cls}` : ""}`} title={m?.title}>
                                            {m && <b className="log-read-marker">{m.short}</b>}
                                            <span className="log-read-value">{main}</span>
                                            {side && <span className="log-read-unit">{side}</span>}
                                            {headerRir == null && run.first.rir != null && <span className="log-read-unit">{t("RIR {value}", { value: run.first.rir })}</span>}
                                        </li>
                                    );
                                })}
                            </ul>
                            {plan.weights && ex.missing === "NoHistory" && <p className="plan-missing">{t("Log it once to get weights.")}</p>}
                            {plan.weights && ex.missing === "TooManyReps" && <p className="plan-missing">{t("Over 15 reps to failure: no weight to suggest.")}</p>}
                        </li>
                    );
                })}
            </ol>
        </div>
    );
}

export default SessionPlanList;
