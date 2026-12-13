import { memo } from "react";
import Checkbox from "../../../components/ui/Checkbox.tsx";
import type { LoggedWorkout } from "../api.ts";
import { cardioSummary, relativeDate } from "../logbookUtils.ts";
import { isWorkingStrengthSet } from "../../insights/analysis.ts";
import SyncBadge, { type SyncState } from "./SyncBadge.tsx";

interface LogSidebarCardProps {
    log: LoggedWorkout;
    colorClass: "strength" | "cardio" | "plyometric" | "mix";
    isActive: boolean;
    isDraft?: boolean;
    /** Set for a session logged on this device that the server hasn't confirmed (or just did). */
    sync?: SyncState;
    /** Receives the log id, so one stable handler serves every card. */
    onSelect: (id: string) => void;
    /** Selection mode: a checkbox in place of the type dot; a click ticks it instead of opening the log. */
    checked?: boolean;
}

const TYPE_LABELS = { strength: "Strength", cardio: "Cardio", plyometric: "Plyo", mix: "Mix" } as const;

function LogSidebarCard({ log, colorClass, isActive, isDraft, sync, onSelect, checked }: LogSidebarCardProps) {
    const exerciseCount = log.exercises.length;
    // Working sets, like the Sets tile in the log: warm-ups are prep, not training.
    const setCount = log.exercises.reduce((n, ex) => n + ex.sets.filter(isWorkingStrengthSet).length, 0);
    const cardio = cardioSummary(log);

    return (
        <div className={`sidebar-card ${colorClass}${isActive && checked === undefined ? " active" : ""}${isDraft ? " draft" : ""}${checked ? " checked" : ""}`} data-id={log.id} onClick={() => onSelect(log.id)}>
            {checked === undefined
                ? <span className={`type-dot ${colorClass}`} data-label={TYPE_LABELS[colorClass]} />
                : <Checkbox checked={checked} aria-label={`Select ${log.name || "Untitled workout"}`} onClick={e => e.stopPropagation()} onChange={() => onSelect(log.id)} />}
            <p className="sidebar-card-name">{log.name || "Untitled workout"}</p>
            <span className="sidebar-card-meta">
                {isDraft ? <span className="draft-badge">Draft</span> : sync && sync !== "synced" ? <SyncBadge state={sync} compact /> : relativeDate(log.loggedAt)} · {cardio ?? `${exerciseCount} ex · ${setCount} set${setCount !== 1 ? "s" : ""}`}
            </span>
        </div>
    );
}

export default memo(LogSidebarCard);
