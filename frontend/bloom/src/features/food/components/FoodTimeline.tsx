import { useState } from "react";
import { CloudOff, Plus } from "lucide-react";
import type { FoodEntryData, NutrientsData } from "../types.ts";
import { describeAmount, formatGrams, formatKcal } from "../foodMath.ts";
import { clockLabel, hourLabel, timelineHours } from "../timeline.ts";

/** An entry as the day shows it: from the server, or still waiting on this device. */
export type DayEntry = FoodEntryData & { pending?: "pending" | "failed"; outboxId?: string };

interface FoodTimelineProps {
    entries: DayEntry[];
    /** The waking hours to always show (from the settings); hours outside them show only when food was eaten then. */
    from: number;
    to: number;
    /** The hour to mark as now (today only). */
    nowHour: number | null;
    onAdd: (hour: number | null) => void;
    onOpen: (entry: FoodEntryData) => void;
    onDiscard: (clientId: string) => void;
    /** Copy or save entries: the whole day (`all`) or the ones picked. */
    onActions: (entries: FoodEntryData[], all: boolean) => void;
}

/**
 * The day hour by hour: each hour can take food (+), and the hours you ate in show their totals and foods. Select
 * picks entries to copy or save.
 */
function FoodTimeline({ entries, from, to, nowHour, onAdd, onOpen, onDiscard, onActions }: FoodTimelineProps) {
    const [selecting, setSelecting] = useState(false);
    const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
    const known = entries.filter(e => !e.pending);
    const chosen = known.filter(e => picked.has(e.id));
    const hours = timelineHours(entries, from, to, nowHour ?? 12);

    function toggle(id: string) {
        setPicked(prev => {
            const next = new Set(prev);
            if (next.has(id)) next.delete(id); else next.add(id);
            return next;
        });
    }

    function stopSelecting() { setSelecting(false); setPicked(new Set()); }

    return (
        <section className="panel food-timeline" aria-labelledby="food-day-heading">
            <header className="food-timeline-head">
                <h2 id="food-day-heading" className="panel-title">Food log</h2>
                <span className="food-muted food-timeline-count">
                    {entries.length === 0 ? "Nothing logged yet" : `${entries.length} ${entries.length === 1 ? "food" : "foods"}`}
                </span>
                {selecting ? (
                    <button type="button" className="food-text-btn food-timeline-more" onClick={stopSelecting}>Cancel</button>
                ) : (
                    <>
                        {known.length > 0 && (
                            <button type="button" className="food-text-btn food-timeline-more" onClick={() => setSelecting(true)}>Select</button>
                        )}
                        <button type="button" className="food-add-btn" onClick={() => onAdd(null)}>
                            <Plus size={15} aria-hidden /> Add<span className="sr-only"> food</span>
                        </button>
                    </>
                )}
            </header>

            <ol className="food-hours">
                {hours.map(h => (
                    <li key={h.hour} className={`food-hour${h.entries.length ? " has-food" : ""}${h.hour === nowHour ? " is-now" : ""}`}>
                        <div className="food-hour-row">
                            <span className="food-hour-chip">{hourLabel(h.hour)}</span>
                            {!selecting && (
                                <button type="button" className="food-hour-add" aria-label={`Add food at ${hourLabel(h.hour)}`} onClick={() => onAdd(h.hour)}>
                                    <Plus size={14} aria-hidden />
                                </button>
                            )}
                            {h.hour === nowHour && h.entries.length === 0 && <span className="food-hour-now">Now</span>}
                            {h.entries.length > 0 && <HourTotals n={h.totals} />}
                        </div>
                        {h.entries.length > 0 && (
                            <ul className="food-hour-entries">
                                {h.entries.map(e => (
                                    <li key={e.id} className={`food-entry${e.pending ? " is-pending" : ""}`}>
                                        <span className="food-entry-time">{e.loggedAt ? clockLabel(new Date(e.loggedAt)) : ""}</span>
                                        {e.pending ? (
                                            <div className="food-entry-card">
                                                <EntryText entry={e} />
                                                <span className={`food-sync-tag${e.pending === "failed" ? " failed" : ""}`}>
                                                    <CloudOff size={13} aria-hidden /> {e.pending === "failed" ? "Couldn't sync" : "Saved on device"}
                                                </span>
                                                {e.pending === "failed" && (
                                                    <button type="button" className="food-text-btn" onClick={() => onDiscard(e.outboxId ?? e.id)}>Discard</button>
                                                )}
                                            </div>
                                        ) : selecting ? (
                                            <label className="food-entry-card food-entry-pick">
                                                <input type="checkbox" checked={picked.has(e.id)} onChange={() => toggle(e.id)} />
                                                <EntryText entry={e} />
                                            </label>
                                        ) : (
                                            <button type="button" className="food-entry-card food-entry-btn" onClick={() => onOpen(e)}>
                                                <EntryText entry={e} />
                                            </button>
                                        )}
                                    </li>
                                ))}
                            </ul>
                        )}
                    </li>
                ))}
            </ol>

            {selecting ? (
                <div className="food-select-bar">
                    <span className="food-muted">{chosen.length} selected</span>
                    <button type="button" className="button-component green food-primary" disabled={chosen.length === 0}
                        onClick={() => { onActions(chosen, chosen.length === known.length); stopSelecting(); }}>
                        Copy or save
                    </button>
                </div>
            ) : known.length > 0 && (
                <button type="button" className="food-text-btn food-copy-day" onClick={() => onActions(known, true)}>
                    Copy or save the day
                </button>
            )}
        </section>
    );
}

/** "432 kcal  58 P  31 C  9 F" for an hour. */
function HourTotals({ n }: { n: NutrientsData }) {
    return (
        <span className="food-hour-totals">
            <span><b>{formatKcal(n.kcal)}</b> kcal</span>
            <MacroTag value={n.proteinG} letter="P" title="Protein" cls="protein" />
            <MacroTag value={n.carbsG} letter="C" title="Carbs" cls="carbs" />
            <MacroTag value={n.fatG} letter="F" title="Fat" cls="fat" />
        </span>
    );
}

function MacroTag({ value, letter, title, cls }: { value: number; letter: string; title: string; cls: string }) {
    return <span className={`food-macro-tag ${cls}`}>{formatGrams(value)}<abbr title={title}>{letter}</abbr></span>;
}

function EntryText({ entry }: { entry: FoodEntryData }) {
    const n = entry.nutrients;
    return (
        <>
            <span className="food-entry-text">
                <span className="food-entry-name">{entry.name}{entry.brand && <span className="food-muted"> · {entry.brand}</span>}</span>
                <span className="food-entry-meta">
                    <span className="food-entry-macros">
                        <MacroTag value={n.proteinG} letter="P" title="Protein" cls="protein" />
                        <MacroTag value={n.carbsG} letter="C" title="Carbs" cls="carbs" />
                        <MacroTag value={n.fatG} letter="F" title="Fat" cls="fat" />
                    </span>
                    <span className="food-muted"> <span className="food-entry-amount">· {describeAmount(entry, { source: false })}</span></span>
                </span>
            </span>
            <span className="food-entry-kcal"><b>{formatKcal(n.kcal)}</b> kcal</span>
        </>
    );
}

export default FoodTimeline;
