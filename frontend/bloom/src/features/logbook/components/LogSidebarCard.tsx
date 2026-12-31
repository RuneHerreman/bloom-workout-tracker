import { memo } from "react";
import Checkbox from "../../../components/ui/Checkbox.tsx";
import KindIcon, { type TrainingKind } from "../../../components/ui/KindIcon.tsx";
import { sportIcon } from "../../../components/ui/sportIcon.ts";
import type { Exercise } from "../../exercises/api.ts";
import { isWorkout, type LoggedWorkout } from "../api.ts";
import { cardioSummary, daySpan, relativeDate, setSummary, shortDay } from "../logbookUtils.ts";
import { ChevronDown, Pencil, Walk } from "../../../components/icons/index.tsx";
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

/** A log in the list: two lines for a workout, a single quiet one for everyday activity. */
function LogSidebarCard({ log, kind, cardio, isActive, isDraft, sync, onSelect, checked }: LogSidebarCardProps) {
    const everyday = !isWorkout(log) && !isDraft;
    const exerciseCount = log.exercises.length;
    const done = cardioSummary(log) ?? setSummary(log, isDraft);

    const day = everyday ? shortDay(log.loggedAt) : relativeDate(log.loggedAt);
    const when = sync && sync !== "synced" ? <SyncBadge state={sync} compact /> : day;

    return (
        <div className={`sidebar-card${isActive && checked === undefined ? " active" : ""}${isDraft ? " draft" : ""}${checked ? " checked" : ""}${everyday ? " everyday" : ""}`} data-id={log.id} onClick={() => onSelect(log.id)}>
            {checked === undefined
                ? isDraft ? <span className="ui-kind plain" aria-hidden><Pencil size={18} /></span> 
                    : everyday ? <EverydayIcon exercise={cardio} /> : <KindIcon kind={kind} exercise={cardio} />
                : <Checkbox checked={checked} aria-label={t("Select {name}", { name: log.name || t("Untitled workout") })} onClick={e => e.stopPropagation()} onChange={() => onSelect(log.id)} />}
            <p className="sidebar-card-name">{log.name || t("Untitled workout")}</p>
            <span className="sidebar-card-meta">
                {isDraft
                    ? <>{t("Draft")}{exerciseCount > 0 && <> · {done}</>}</>
                    // Each fact on its own: one that doesn't fit the line is left out whole.
                    : everyday ? [when, ...done.split(" · ")].map((fact, i) => <span key={i}>· {fact}</span>)
                    : <>{when} · {done}</>}
            </span>
        </div>
    );
}

/** Everyday activity that follows on each other, as one quiet row that opens to the logs themselves. */
export function EverydayRunCard({ logs, open, onToggle }: { logs: LoggedWorkout[]; open: boolean; onToggle: () => void }) {
    const facts = [daySpan(logs), ...(cardioSummary(...logs)?.split(" · ") ?? [])];
    return (
        <button type="button" className="sidebar-card everyday everyday-run" aria-expanded={open} onClick={onToggle}>
            <span className="log-everyday-icon" aria-hidden><Walk size={18} /></span>
            <span className="sidebar-card-name">{t("{count} everyday", { count: logs.length })}</span>
            <span className="sidebar-card-meta">{facts.map((fact, i) => <span key={i}>· {fact}</span>)}</span>
            <ChevronDown size={16} aria-hidden className="everyday-run-chevron" />
        </button>
    );
}

/** Its sport without the coloured circle, so a workout stands out between them. */
function EverydayIcon({ exercise }: { exercise: Exercise | null }) {
    const Glyph = sportIcon(exercise);
    // eslint-disable-next-line react-hooks/static-components -- one of a fixed set, never made here
    return <span className="log-everyday-icon" role="img" aria-label={t("Everyday")} title={t("Everyday")}><Glyph size={18} /></span>;
}

export default memo(LogSidebarCard);
