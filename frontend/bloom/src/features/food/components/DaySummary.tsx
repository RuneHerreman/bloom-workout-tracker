import type { ReactNode } from "react";
import type { ExpenditureData, FoodDayStatus, NutrientsData, NutritionTargetsData } from "../types.ts";
import { fill, formatGrams, formatKcal } from "../foodMath.ts";
import ExpenditureLine from "./ExpenditureLine.tsx";

interface DaySummaryProps {
    totals: NutrientsData;
    targets: NutritionTargetsData | null;
    status: FoodDayStatus;
    empty: boolean;
    onEditTargets: () => void;
    onStatus: (status: FoodDayStatus) => void;
    onAdd: () => void;
    onQuickAdd: () => void;
    statusBusy: boolean;
    /** Null while loading or when the estimate is switched off. */
    expenditure: ExpenditureData | null;
    /** The weekly check-in (#111), when it's on and this is today. */
    checkIn?: ReactNode;
}

const MACROS = [
    { key: "proteinG", target: "proteinG", label: "Protein", cls: "protein" },
    { key: "carbsG", target: "carbsG", label: "Carbs", cls: "carbs" },
    { key: "fatG", target: "fatG", label: "Fat", cls: "fat" },
] as const;

/**
 * The day against its targets: calories first, then the three macros as plain bars. Going over just fills the bar:
 * no red, no warnings (Bloom learns from what you ate, it doesn't grade it).
 */
function DaySummary({ totals, targets, status, empty, onEditTargets, onStatus, onAdd, onQuickAdd, statusBusy, expenditure, checkIn }: DaySummaryProps) {
    const left = targets ? targets.kcal - totals.kcal : null;
    return (
        <section className="panel food-summary" aria-label="Day total">
            <div className="food-kcal">
                <b>{formatKcal(totals.kcal)}</b>
                <span>{targets ? `of ${formatKcal(targets.kcal)} kcal` : "kcal"}</span>
            </div>
            {targets && (
                <>
                    <div className="food-bar food-bar-kcal" aria-hidden><span style={{ width: `${fill(totals.kcal, targets.kcal) * 100}%` }} /></div>
                    <p className="food-muted food-left">
                        {left! >= 0 ? `${formatKcal(left!)} kcal left` : `${formatKcal(-left!)} kcal over`}
                    </p>
                </>
            )}

            <ul className="food-macros">
                {MACROS.map(m => (
                    <li key={m.key} className={`food-macro ${m.cls}`}>
                        <span className="food-macro-head">
                            <span><span className="macro-dot" aria-hidden />{m.label}</span>
                            <span className="food-macro-value">
                                {formatGrams(totals[m.key])}{targets ? ` / ${formatGrams(targets[m.target])}` : ""} g
                            </span>
                        </span>
                        {targets && <span className="food-bar" aria-hidden><span style={{ width: `${fill(totals[m.key], targets[m.target]) * 100}%` }} /></span>}
                    </li>
                ))}
            </ul>

            {empty && (
                <div className="food-empty">
                    <p>Nothing logged on this day yet.</p>
                    <div className="food-empty-actions">
                        <button type="button" className="button-component green food-primary" onClick={onAdd}>Add a food</button>
                        <button type="button" className="button-component modern" onClick={onQuickAdd}>Quick add</button>
                    </div>
                </div>
            )}

            {expenditure && <ExpenditureLine expenditure={expenditure} />}
            {checkIn}

            <div className="food-summary-foot">
                <label className="food-check">
                    <input type="checkbox" checked={status === "Incomplete"} disabled={statusBusy}
                        onChange={e => onStatus(e.target.checked ? "Incomplete" : "Complete")} />
                    <span>Not everything is logged</span>
                </label>
                <button type="button" className="food-text-btn" onClick={onEditTargets}>
                    {targets ? "Edit targets" : "Set targets"}
                </button>
            </div>
        </section>
    );
}

export default DaySummary;
