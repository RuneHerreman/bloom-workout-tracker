import type { NutrientsData, NutritionTargetsData } from "../types.ts";
import { fill, formatGrams, formatKcal } from "../foodMath.ts";
import { KcalMark, NUTRIENT_ROWS } from "./Macro.tsx";

/**
 * The day against its targets, MacroFactor's header: calories, protein, fat, carbs as "eaten / target" on one line
 * each, a bar in the macro's colour under it. Going over just fills the bar: no red, no warnings (Bloom learns from what
 * you ate, it doesn't grade it). Without targets it offers to set them right there (#121).
 */
function DayBars({ totals, targets, onSetTargets, onNutrients }: {
    totals: NutrientsData; targets: NutritionTargetsData | null; onSetTargets: () => void;
    /** Opens every nutrient of the day (vitamins, minerals, the breakdowns). */
    onNutrients?: () => void;
}) {
    const left = targets ? targets.kcal - totals.kcal : null;
    return (
        <section className="food-bars" aria-label="Day total">
            <ul>
                {NUTRIENT_ROWS.map(b => {
                    const value = totals[b.key];
                    const target = targets?.[b.key] ?? null;
                    const show = b.key === "kcal" ? formatKcal : formatGrams;
                    const unit = b.key === "kcal" ? " kcal" : " g";
                    const extra = b.key === "kcal" && left != null ? `, ${left >= 0 ? `${formatKcal(left)} kcal left` : `${formatKcal(-left)} kcal over`}` : "";
                    return (
                        <li key={b.key} className={`food-bars-item ${b.cls}`}>
                            <span className="sr-only">{`${b.label}: ${show(value)}${target != null ? ` of ${show(target)}` : ""}${unit}${extra}`}</span>
                            <span className="food-bars-value" aria-hidden title={extra ? extra.slice(2) : undefined}>
                                <span className="food-bars-label">{b.key === "kcal" ? <KcalMark /> : b.letter}</span>
                                <b>{show(value)}</b>
                                {target != null && <span className="food-bars-target">/ {show(target)}</span>}
                            </span>
                            <span className="food-bar" aria-hidden><span style={{ width: `${(target ? fill(value, target) : 0) * 100}%` }} /></span>
                        </li>
                    );
                })}
            </ul>
            {(!targets || targets.dayKind || onNutrients) && (
                <p className="food-left food-left-unset">
                    {!targets && <span className="food-muted">No targets for this day.</span>}
                    {targets?.dayKind && <span className="food-muted">{targets.dayKind} day · {formatKcal(targets.kcal)} kcal</span>}
                    <span className="food-bars-actions">
                        {!targets && <button type="button" className="food-text-btn food-action-btn" onClick={onSetTargets}>Set targets</button>}
                        {onNutrients && <button type="button" className="food-text-btn food-action-btn" onClick={onNutrients}>Nutrients</button>}
                    </span>
                </p>
            )}
        </section>
    );
}

export default DayBars;
