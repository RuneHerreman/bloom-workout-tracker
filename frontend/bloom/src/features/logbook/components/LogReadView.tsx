import type { Exercise } from "../../exercises/api.ts";
import type { LoggedExercise, LoggedSet } from "../api.ts";
import { setParts } from "../logbookUtils.ts";
import { bodyweightLabel } from "../../../utils/bodyweight.ts";
import { MapPin } from "lucide-react";
import { groupAttrs, groupFlags, groupLabel } from "../../../utils/exerciseGroups.ts";
import "../log-read.css";

interface LogReadViewProps {
    exercises: LoggedExercise[];
    exerciseInfo: Record<string, Exercise>;
    /** Opens the editor scrolled to this exercise. */
    onEditExercise: (order: number) => void;
}

const MARKER: Record<string, { short: string; cls: string; title: string }> = {
    WarmUp: { short: "W", cls: "marker-w", title: "Warm-up" },
    DropSet: { short: "D", cls: "marker-d", title: "Drop set" },
    Failure: { short: "F", cls: "marker-f", title: "To failure" },
};

/** Identical sets in a row count as one: three times 8 at 59 kg reads as "3 × 8 · 59 kg". */
function groupSets(sets: LoggedSet[]) {
    const groups: { set: LoggedSet; count: number; key: string }[] = [];
    for (const set of sets) {
        const key = JSON.stringify([set.type, set.reps, set.weight, set.weightUnit, set.rir, set.distance, set.distanceUnit, set.duration, set.marker ?? null]);
        const last = groups.at(-1);
        if (last?.key === key) last.count++;
        else groups.push({ set, count: 1, key });
    }
    return groups;
}

/** What was done ("3 × 8", "5.2 km") and with what ("59 kg", "BW + 10 kg", "reps", "26m 0s"). */
function describe(set: LoggedSet, count: number, bodyweight: boolean): { main: string; side: string } {
    const p = setParts(set);
    if (set.type === "Cardio") {
        const main = [p.value, p.unit].filter(Boolean).join(" ");
        return { main: count > 1 ? `${count} × ${main}` : main, side: p.detail };
    }
    const load = bodyweight && set.weight != null ? bodyweightLabel(set.weight, set.weightUnit)
        : set.weight != null && set.weight > 0 ? `${p.value} ${p.unit}` : "reps";
    const rir = set.rir != null ? ` @${set.rir}` : "";
    return { main: `${count} × ${set.reps ?? "—"}`, side: `${load}${rir}` };
}

/** Dense, read-only page of a log or template: a ruled line per exercise with its sets summed up. */
function LogReadView({ exercises, exerciseInfo, onEditExercise }: LogReadViewProps) {
    if (exercises.length === 0) return <p className="log-read-empty">No exercises yet.</p>;
    const ordered = [...exercises].sort((a, b) => a.order - b.order);
    return (
        <ol className="log-read-list">
            {ordered.map((ex, i) => {
                const grouping = groupAttrs(ex.group, groupFlags(ordered, i));
                const info = exerciseInfo[ex.exerciseId];
                const name = info?.name ?? "Unknown exercise";
                const sets = [...ex.sets].sort((a, b) => a.order - b.order);
                return (
                    <li key={ex.order} className="log-read-item" {...grouping.data}>
                        <span className="log-read-index" aria-hidden={!groupLabel(ex)} title={groupLabel(ex) ? "Superset / circuit" : undefined}><span>{groupLabel(ex) ?? i + 1}</span></span>
                        <div className="log-read-head">
                            <button
                                type="button"
                                className="log-read-name"
                                title={`Edit ${name}`}
                                onClick={() => onEditExercise(ex.order)}
                            >
                                {name}
                            </button>
                            {ex.gpxData && <MapPin size={12} className="log-read-gpx" aria-label="Has a GPS track" />}
                            {ex.note?.trim() && <span className="log-read-note">{ex.note}</span>}
                        </div>
                        <ul className="log-read-sets" aria-label={`${name} sets`}>
                            {groupSets(sets).map((g, j) => {
                                const m = g.set.marker ? MARKER[g.set.marker] : undefined;
                                const d = describe(g.set, g.count, !!info?.bodyweightShare);
                                return (
                                    <li key={j} className={`log-read-set${m ? ` ${m.cls}` : ""}`} title={m?.title}>
                                        {m && <b className="log-read-marker">{m.short}</b>}
                                        <span className="log-read-value">{d.main}</span>
                                        {d.side && <span className="log-read-unit">{d.side}</span>}
                                    </li>
                                );
                            })}
                        </ul>
                    </li>
                );
            })}
        </ol>
    );
}

export default LogReadView;
