import type { GetSessionPlanOutput, SessionPlanSetData } from "../templates/api.ts";
import { adviceLines } from "../logbook/suggestions.ts";
import { displayDuration } from "../../utils/workoutUtils.ts";
import { t } from "../../i18n/index.ts";

const SHORT: Record<string, string> = { WarmUp: "W", DropSet: "D", Failure: "F" };
const weightText = (n: number) => Number.isInteger(n) ? String(n) : String(Math.round(n * 100) / 100);

const unitText = (unit: string) => unit.toLowerCase();

/** A cardio set: "2 km · 10m 0s". */
function cardioText(set: SessionPlanSetData): string {
    return [set.distance != null ? `${weightText(set.distance)} ${set.distanceUnit === "miles" ? "mi" : set.distanceUnit === "meters" ? "m" : "km"}` : null,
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

/**
 * A session plan as a list to read in the gym (#89). Each exercise is a header (with its RIR when every working set
 * shares it) and as few lines as it takes: warm-ups on one muted line, identical sets folded into "3 × 6  62.5 kg".
 * The numbers come from the server; this only shows them.
 */
function SessionPlanList({ plan }: { plan: GetSessionPlanOutput }) {
    const notes = plan.advice ? adviceLines(plan.advice) : [];
    return (
        <div className="plan-list">
            {notes.length > 0 && <p className="plan-note">{notes[0]}</p>}
            {plan.exercises.map(ex => {
                const unit = unitText(ex.weightUnit);
                const warmUps = ex.sets.filter(s => s.marker === "WarmUp");
                const working = ex.sets.filter(s => s.marker !== "WarmUp");
                const rirs = [...new Set(working.map(s => s.rir).filter(r => r != null))];
                const headerRir = rirs.length === 1 ? rirs[0] : null;
                return (
                    <section key={`${ex.order}-${ex.exerciseId}`} className="plan-exercise" aria-label={ex.name}>
                        <header className="plan-exercise-head">
                            <h3 className="plan-exercise-name">{ex.name}</h3>
                            {headerRir != null && <span className="plan-rir">{t("RIR {value}", { value: headerRir })}</span>}
                        </header>
                        <ul className="plan-sets">
                            {warmUps.length > 0 && (
                                <li className="is-warmup">
                                    <span className="set-marker-chip marker-w" aria-label={t("Warm-up")}>W</span>
                                    <span className="plan-warmups">
                                        {warmUps.map((w, i) => w.weight != null ? `${weightText(w.weight)}${i === 0 ? ` ${unit}` : ""} × ${w.reps ?? ""}` : `× ${w.reps ?? ""}`).join(" · ")}
                                    </span>
                                </li>
                            )}
                            {runs(working).map(({ first, count }) => {
                                const short = first.marker ? SHORT[first.marker] : null;
                                const cardio = first.type === "Cardio";
                                return (
                                    <li key={first.order}>
                                        {short
                                            ? <span className={`set-marker-chip marker-${short.toLowerCase()}`} aria-label={short === "D" ? t("Drop set") : t("Failure")}>{short}</span>
                                            : <span className="plan-count" aria-hidden />}
                                        <span className="plan-sets-reps">
                                            {cardio ? (count > 1 ? `${count} ×` : "") : `${count} × ${first.reps ?? "—"}`}
                                        </span>
                                        <span className="plan-set-load">
                                            {cardio ? cardioText(first) : first.weight != null ? `${weightText(first.weight)} ${unit}` : ""}
                                        </span>
                                        {headerRir == null && first.rir != null && <span className="plan-rir">{t("RIR {value}", { value: first.rir })}</span>}
                                    </li>
                                );
                            })}
                        </ul>
                        {plan.weights && ex.missing === "NoHistory" && <p className="plan-missing">{t("Log it once to get weights.")}</p>}
                        {plan.weights && ex.missing === "TooManyReps" && <p className="plan-missing">{t("Over 15 reps to failure: no weight to suggest.")}</p>}
                    </section>
                );
            })}
        </div>
    );
}

export default SessionPlanList;
