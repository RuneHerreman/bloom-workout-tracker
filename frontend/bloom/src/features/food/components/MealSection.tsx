import { CloudOff, Plus } from "lucide-react";
import type { FoodEntryData, MealName } from "../../../assets/js/data/apiTypes.ts";
import { describeAmount, formatKcal, sumNutrients } from "../foodMath.ts";
import NutrientLine from "./NutrientLine.tsx";

/** An entry as the day shows it: from the server, or still waiting on this device. */
export type DayEntry = FoodEntryData & { pending?: "pending" | "failed" };

interface MealSectionProps {
    meal: MealName;
    entries: DayEntry[];
    onAdd: (meal: MealName) => void;
    onOpen: (entry: FoodEntryData) => void;
    onDiscard: (clientId: string) => void;
}

/** One meal: its total, its entries (each opens to edit) and an add button. */
function MealSection({ meal, entries, onAdd, onOpen, onDiscard }: MealSectionProps) {
    const total = sumNutrients(entries.map(e => e.nutrients));
    const headingId = `meal-${meal.toLowerCase()}`;
    return (
        <section className="panel food-meal" aria-labelledby={headingId}>
            <header className="food-meal-head">
                <h2 id={headingId} className="panel-title">{meal}</h2>
                {entries.length > 0 && <span className="food-muted food-meal-kcal">{formatKcal(total.kcal)} kcal</span>}
                <button type="button" className="food-add-btn" onClick={() => onAdd(meal)}>
                    <Plus size={15} aria-hidden /> Add<span className="sr-only"> to {meal.toLowerCase()}</span>
                </button>
            </header>
            {entries.length > 0 && (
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
                                        <button type="button" className="food-text-btn" onClick={() => onDiscard(e.id)}>Discard</button>
                                    )}
                                </div>
                            ) : (
                                <button type="button" className="food-entry-row food-entry-btn" onClick={() => onOpen(e)}>
                                    <EntryText entry={e} />
                                </button>
                            )}
                        </li>
                    ))}
                </ul>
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

export default MealSection;
