import type { NutrientsData, NutritionTargetsData } from "../types.ts";
import { fill, formatGrams, formatKcal } from "../foodMath.ts";

const BARS = [
    { key: "kcal", label: "Calories", cls: "kcal", unit: "" },
    { key: "proteinG", label: "Protein", cls: "protein", unit: " g" },
    { key: "carbsG", label: "Carbs", cls: "carbs", unit: " g" },
    { key: "fatG", label: "Fat", cls: "fat", unit: " g" },
] as const;

/**
 * The day against its targets in one row: calories and the three macros, eaten / target with a thin bar each.
 * Going over just fills the bar: no red, no warnings (Bloom learns from what you ate, it doesn't grade it).
 * Without targets it offers to set them right there (#121), so nobody has to find the button at the bottom.
 */
function DayBars({ totals, targets, onSetTargets }: { totals: NutrientsData; targets: NutritionTargetsData | null; onSetTargets: () => void }) {
    const left = targets ? targets.kcal - totals.kcal : null;
    return (
        <section className="food-bars" aria-label="Day total">
            <ul>
                {BARS.map(b => {
                    const value = totals[b.key];
                    const target = targets?.[b.key] ?? null;
                    const show = b.key === "kcal" ? formatKcal : formatGrams;
                    return (
                        <li key={b.key} className={`food-bars-item ${b.cls}`}>
                            <span className="food-bars-label">{b.label}</span>
                            <span className="food-bars-value">
                                <b>{show(value)}</b>{target != null ? <span> / {show(target)}{b.unit}</span> : b.unit || " kcal"}
                            </span>
                            <span className="food-bar" aria-hidden><span style={{ width: `${(target ? fill(value, target) : 0) * 100}%` }} /></span>
                        </li>
                    );
                })}
            </ul>
            {left != null ? (
                <p className="food-muted food-left">{left >= 0 ? `${formatKcal(left)} kcal left` : `${formatKcal(-left)} kcal over`}</p>
            ) : (
                <p className="food-left food-left-unset">
                    <span className="food-muted">No targets for this day.</span>
                    <button type="button" className="food-text-btn food-action-btn" onClick={onSetTargets}>Set targets</button>
                </p>
            )}
        </section>
    );
}

export default DayBars;
