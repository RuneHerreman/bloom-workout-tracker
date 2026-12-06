import { useState } from "react";
import { CloudOff, Plus } from "lucide-react";
import type { FoodEntryData } from "../../../assets/js/data/apiTypes.ts";
import { describeAmount, formatKcal } from "../foodMath.ts";
import NutrientLine from "./NutrientLine.tsx";

/** An entry as the day shows it: from the server, or still waiting on this device. */
export type DayEntry = FoodEntryData & { pending?: "pending" | "failed"; outboxId?: string };

interface FoodDayListProps {
    entries: DayEntry[];
    kcal: number;
    onAdd: () => void;
    onOpen: (entry: FoodEntryData) => void;
    onDiscard: (clientId: string) => void;
    /** Copy or save entries: the whole day (`all`) or the ones picked. */
    onActions: (entries: FoodEntryData[], all: boolean) => void;
}

/** The day: everything logged, in order. Each entry opens to edit; Select picks some to copy or save. */
function FoodDayList({ entries, kcal, onAdd, onOpen, onDiscard, onActions }: FoodDayListProps) {
    const [selecting, setSelecting] = useState(false);
    const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
    const known = entries.filter(e => !e.pending);
    const chosen = known.filter(e => picked.has(e.id));

    function toggle(id: string) {
        setPicked(prev => {
            const next = new Set(prev);
            if (next.has(id)) next.delete(id); else next.add(id);
            return next;
        });
    }

    function stopSelecting() { setSelecting(false); setPicked(new Set()); }

    return (
        <section className="panel food-meal" aria-labelledby="food-day-heading">
            <header className="food-meal-head">
                <h2 id="food-day-heading" className="panel-title">Logged</h2>
                {entries.length > 0 && <span className="food-muted food-meal-kcal">{formatKcal(kcal)} kcal</span>}
                {selecting ? (
                    <button type="button" className="food-text-btn food-meal-more" onClick={stopSelecting}>Cancel</button>
                ) : (
                    <>
                        {known.length > 0 && (
                            <button type="button" className="food-text-btn food-meal-more" onClick={() => setSelecting(true)}>Select</button>
                        )}
                        <button type="button" className="food-add-btn" onClick={onAdd}>
                            <Plus size={15} aria-hidden /> Add<span className="sr-only"> food</span>
                        </button>
                    </>
                )}
            </header>
            {entries.length === 0 ? (
                <p className="food-muted food-day-empty">Nothing logged yet.</p>
            ) : (
                <ul className="food-entries">
                    {entries.map(e => (
                        <li key={e.id} className={`food-entry${e.pending ? " is-pending" : ""}`}>
                            {e.pending ? (
                                <div className="food-entry-row">
                                    <EntryText entry={e} />
                                    <span className={`food-sync-tag${e.pending === "failed" ? " failed" : ""}`}>
                                        <CloudOff size={13} aria-hidden /> {e.pending === "failed" ? "Couldn't sync" : "Saved on device"}
                                    </span>
                                    {e.pending === "failed" && (
                                        <button type="button" className="food-text-btn" onClick={() => onDiscard(e.outboxId ?? e.id)}>Discard</button>
                                    )}
                                </div>
                            ) : selecting ? (
                                <label className="food-entry-row food-entry-pick">
                                    <input type="checkbox" checked={picked.has(e.id)} onChange={() => toggle(e.id)} />
                                    <EntryText entry={e} />
                                </label>
                            ) : (
                                <button type="button" className="food-entry-row food-entry-btn" onClick={() => onOpen(e)}>
                                    <EntryText entry={e} />
                                </button>
                            )}
                        </li>
                    ))}
                </ul>
            )}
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

function EntryText({ entry }: { entry: FoodEntryData }) {
    return (
        <span className="food-entry-text">
            <span className="food-entry-name">{entry.name}{entry.brand && <span className="food-muted"> · {entry.brand}</span>}</span>
            <span className="food-entry-meta">
                <span className="food-muted">{describeAmount(entry)}</span>
                <NutrientLine n={entry.nutrients} className="food-entry-nutrients" />
            </span>
        </span>
    );
}

export default FoodDayList;
