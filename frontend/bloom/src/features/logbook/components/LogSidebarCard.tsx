import { memo } from "react";
import Checkbox from "../../../components/ui/Checkbox.tsx";
import KindIcon, { type TrainingKind } from "../../../components/ui/KindIcon.tsx";
import type { Exercise } from "../../exercises/api.ts";
import type { LoggedWorkout } from "../api.ts";
import { cardioSummary, relativeDate } from "../logbookUtils.ts";
import { isWorkingStrengthSet } from "../../insights/analysis.ts";
import { Pencil } from "../../../components/icons/index.tsx";
import SyncBadge, { type SyncState } from "./SyncBadge.tsx";
import {t} from "../../../i18n/index.ts";

interface LogSidebarCardProps {
    log: LoggedWorkout;
    kind: TrainingKind;
    /** Its main cardio exercise, for the icon. */
    cardio: Exercise | null;
    isActive: boolean;
    isDraft?: boolean;
    /** Set for a session logged on this device that the server hasn't confirmed (or just did). */
    sync?: SyncState;
    /** Receives the log id, so one stable handler serves every card. */
    onSelect: (id: string) => void;
    /** Selection mode: a checkbox in place of the icon; a click ticks it instead of opening the log. */
    checked?: boolean;
}

function LogSidebarCard({ log, kind, cardio, isActive, isDraft, sync, onSelect, checked }: LogSidebarCardProps) {
    const exerciseCount = log.exercises.length;
    // Working sets, like the Sets tile in the log: warm-ups are prep, not training. A draft counts what's planned.
    const setCount = log.exercises.reduce((n, ex) => n + (isDraft ? ex.sets : ex.sets.filter(isWorkingStrengthSet)).length, 0);
    const done = cardioSummary(log) ?? (setCount === 1 ? t("{exerciseCount} ex · {setCount} set", { exerciseCount, setCount }) : t("{exerciseCount} ex · {setCount} sets", { exerciseCount, setCount }));

    return (
        <div className={`sidebar-card${isActive && checked === undefined ? " active" : ""}${isDraft ? " draft" : ""}${checked ? " checked" : ""}`} data-id={log.id} onClick={() => onSelect(log.id)}>
            {checked === undefined
                ? isDraft ? <span className="ui-kind plain" aria-hidden><Pencil size={18} /></span> : <KindIcon kind={kind} exercise={cardio} />
                : <Checkbox checked={checked} aria-label={t("Select {name}", { name: log.name || t("Untitled workout") })} onClick={e => e.stopPropagation()} onChange={() => onSelect(log.id)} />}
            <p className="sidebar-card-name">{log.name || t("Untitled workout")}</p>
            <span className="sidebar-card-meta">
                {isDraft
                    ? <>{t("Draft")}{exerciseCount > 0 && <> · {done}</>}</>
                    : <>{sync && sync !== "synced" ? <SyncBadge state={sync} compact /> : relativeDate(log.loggedAt)} · {done}</>}
            </span>
        </div>
    );
}

export default memo(LogSidebarCard);
