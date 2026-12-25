import { memo } from "react";
import Checkbox from "../../../components/ui/Checkbox.tsx";
import KindIcon, { type TrainingKind } from "../../../components/ui/KindIcon.tsx";
import type { Discipline } from "../../exercises/api.ts";
import type { LoggedWorkout } from "../api.ts";
import { cardioSummary, relativeDate } from "../logbookUtils.ts";
import { isWorkingStrengthSet } from "../../insights/analysis.ts";
import SyncBadge, { type SyncState } from "./SyncBadge.tsx";
import {t} from "../../../i18n/index.ts";

interface LogSidebarCardProps {
    log: LoggedWorkout;
    kind: TrainingKind;
    discipline: Discipline | null;
    isActive: boolean;
    isDraft?: boolean;
    /** Set for a session logged on this device that the server hasn't confirmed (or just did). */
    sync?: SyncState;
    /** Receives the log id, so one stable handler serves every card. */
    onSelect: (id: string) => void;
    /** Selection mode: a checkbox in place of the icon; a click ticks it instead of opening the log. */
    checked?: boolean;
}

function LogSidebarCard({ log, kind, discipline, isActive, isDraft, sync, onSelect, checked }: LogSidebarCardProps) {
    const exerciseCount = log.exercises.length;
    // Working sets, like the Sets tile in the log: warm-ups are prep, not training.
    const setCount = log.exercises.reduce((n, ex) => n + ex.sets.filter(isWorkingStrengthSet).length, 0);
    const cardio = cardioSummary(log);

    return (
        <div className={`sidebar-card${isActive && checked === undefined ? " active" : ""}${isDraft ? " draft" : ""}${checked ? " checked" : ""}`} data-id={log.id} onClick={() => onSelect(log.id)}>
            {checked === undefined
                ? <KindIcon kind={kind} discipline={discipline} />
                : <Checkbox checked={checked} aria-label={t("Select {name}", { name: log.name || t("Untitled workout") })} onClick={e => e.stopPropagation()} onChange={() => onSelect(log.id)} />}
            <p className="sidebar-card-name">{log.name || t("Untitled workout")}</p>
            <span className="sidebar-card-meta">
                {isDraft ? <span className="draft-badge">{t("Draft")}</span> : sync && sync !== "synced" ? <SyncBadge state={sync} compact /> : relativeDate(log.loggedAt)} · {cardio ?? (setCount === 1 ? t("{exerciseCount} ex · {setCount} set", { exerciseCount, setCount }) : t("{exerciseCount} ex · {setCount} sets", { exerciseCount, setCount }))}
            </span>
        </div>
    );
}

export default memo(LogSidebarCard);
