import EmptyState from "../../../components/ui/EmptyState.tsx";
import type { Exercise } from "../../exercises/api.ts";
import type { LoggedExercise } from "../api.ts";
import { describeGroup, groupSets } from "../groupSets.ts";
import { MapPin } from "../../../components/icons/index.tsx";
import { groupAttrs, groupFlags, groupLabel } from "../../../utils/exerciseGroups.ts";
import "../log-read.css";
import InjuryFlag from "../../injuries/InjuryFlag.tsx";
import type { InjuryFlagData } from "../../injuries/useInjuryFlags.ts";
import {t} from "../../../i18n/index.ts";

interface LogReadViewProps {
    exercises: LoggedExercise[];
    exerciseInfo: Record<string, Exercise>;
    /** Opens the editor scrolled to this exercise. */
    onEditExercise: (order: number) => void;
    /** What an injury says to avoid, by exercise id. */
    injuries?: ReadonlyMap<string, InjuryFlagData>;
}

const MARKER: Record<string, { short: string; cls: string; title: string }> = {
    WarmUp: { short: "W", cls: "marker-w", title: t("Warm-up") },
    DropSet: { short: "D", cls: "marker-d", title: t("Drop set") },
    Failure: { short: "F", cls: "marker-f", title: t("To failure") },
    Recovery: { short: "R", cls: "marker-r", title: t("Recovery") },
    CoolDown: { short: "C", cls: "marker-c", title: t("Cool-down") },
};

/** Dense, read-only page of a log or template: the sets of an exercise under its name, warm-ups on their own row. */
function LogReadView({ exercises, exerciseInfo, onEditExercise, injuries }: LogReadViewProps) {
    if (exercises.length === 0) return <EmptyState>{t("No exercises yet.")}</EmptyState>;
    const ordered = [...exercises].sort((a, b) => a.order - b.order);
    return (
        <ol className="ui-card log-read-list">
            {ordered.map((ex, i) => {
                const grouping = groupAttrs(ex.group, groupFlags(ordered, i));
                const info = exerciseInfo[ex.exerciseId];
                const name = info?.name ?? t("Unknown exercise");
                const bodyweight = !!info?.bodyweightShare;
                const groups = groupSets([...ex.sets].sort((a, b) => a.order - b.order));
                const warmUps = groups.filter(g => g.set.marker === "WarmUp"), working = groups.filter(g => g.set.marker !== "WarmUp");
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
                            {(ex.gpxData || ex.hasRoute) && <MapPin size={18} className="log-read-gpx" aria-label={t("Has an activity file")} />}
                            {ex.note?.trim() && <span className="log-read-note">{ex.note}</span>}
                            <InjuryFlag flag={injuries?.get(ex.exerciseId)} name={name} />
                        </div>
                        <div className="log-read-sets">
                            {warmUps.length > 0 && <SetChips groups={warmUps} label={t("Warm-up")} bodyweight={bodyweight} />}
                            {working.length > 0 && <SetChips groups={working} label={t("{name} sets", { name })} bodyweight={bodyweight} />}
                        </div>
                    </li>
                );
            })}
        </ol>
    );
}

/** One row of chips, a chip per run of equal sets. */
function SetChips({ groups, label, bodyweight }: { groups: ReturnType<typeof groupSets>; label: string; bodyweight: boolean }) {
    return (
        <ul className="log-read-chips" aria-label={label}>
            {groups.map((g, i) => {
                const m = g.set.marker ? MARKER[g.set.marker] : undefined;
                const d = describeGroup(g, bodyweight);
                return (
                    <li key={i} className={`log-read-set${m ? ` ${m.cls}` : ""}`} title={m?.title}>
                        {m && <b className="log-read-marker">{m.short}</b>}
                        <span className="log-read-value">{d.main}</span>
                        {d.side && <span className="log-read-unit">{d.side}</span>}
                    </li>
                );
            })}
        </ul>
    );
}

export default LogReadView;
