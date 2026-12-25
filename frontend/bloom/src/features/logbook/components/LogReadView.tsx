import EmptyState from "../../../components/ui/EmptyState.tsx";
import type { Exercise } from "../../exercises/api.ts";
import type { LoggedExercise } from "../api.ts";
import { describeGroup, groupSets } from "../groupSets.ts";
import { MapPin } from "../../../components/icons/index.tsx";
import { groupAttrs, groupFlags, groupLabel } from "../../../utils/exerciseGroups.ts";
import "../log-read.css";
import {t} from "../../../i18n/index.ts";

interface LogReadViewProps {
    exercises: LoggedExercise[];
    exerciseInfo: Record<string, Exercise>;
    /** Opens the editor scrolled to this exercise. */
    onEditExercise: (order: number) => void;
}

const MARKER: Record<string, { short: string; cls: string; title: string }> = {
    WarmUp: { short: "W", cls: "marker-w", title: t("Warm-up") },
    DropSet: { short: "D", cls: "marker-d", title: t("Drop set") },
    Failure: { short: "F", cls: "marker-f", title: t("To failure") },
};

/** Dense, read-only page of a log or template: a ruled line per exercise with its sets summed up. */
function LogReadView({ exercises, exerciseInfo, onEditExercise }: LogReadViewProps) {
    if (exercises.length === 0) return <EmptyState>{t("No exercises yet.")}</EmptyState>;
    const ordered = [...exercises].sort((a, b) => a.order - b.order);
    return (
        <ol className="ui-card log-read-list">
            {ordered.map((ex, i) => {
                const grouping = groupAttrs(ex.group, groupFlags(ordered, i));
                const info = exerciseInfo[ex.exerciseId];
                const name = info?.name ?? t("Unknown exercise");
                const sets = [...ex.sets].sort((a, b) => a.order - b.order);
                return (
                    <li key={ex.order} className="log-read-item" {...grouping.data}>
                        <span className="log-read-index" aria-hidden={!groupLabel(ex)} title={groupLabel(ex) ? t("Superset / circuit") : undefined}><span>{groupLabel(ex) ?? i + 1}</span></span>
                        <div className="log-read-head">
                            <button
                                type="button"
                                className="log-read-name"
                                title={t("Edit {name}", { name })}
                                onClick={() => onEditExercise(ex.order)}
                            >
                                {name}
                            </button>
                            {(ex.gpxData || ex.hasRoute) && <MapPin size={12} className="log-read-gpx" aria-label={t("Has a GPS track")} />}
                            {ex.note?.trim() && <span className="log-read-note">{ex.note}</span>}
                        </div>
                        <ul className="log-read-sets" aria-label={t("{name} sets", { name })}>
                            {groupSets(sets).map((g, j) => {
                                const m = g.set.marker ? MARKER[g.set.marker] : undefined;
                                const d = describeGroup(g, !!info?.bodyweightShare);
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
