import type { ReactNode } from "react";
import type { NutrientsData, NutritionTargetsData } from "../types.ts";
import { fill, formatGrams, formatKcal } from "../foodMath.ts";
import { KcalMark, NUTRIENT_ROWS } from "./Macro.tsx";
import {t} from "../../../i18n/index.ts";

/**
 * The day against its targets, MacroFactor's header: calories, protein, fat, carbs as "eaten / target" on one line
 * each, a bar in the macro's colour under it. Going over just fills the bar: no red, no warnings (Bloom learns from what
 * you ate, it doesn't grade it). Under them the goal and expenditure (the plan is set in the macro calculator). Every nutrient of the day
 * opens from the page header's nutrients button.
 */
function DayBars({ totals, targets, foot }: { totals: NutrientsData; targets: NutritionTargetsData | null; foot?: ReactNode }) {
    const left = targets ? targets.kcal - totals.kcal : null;
    return (
        <section className="food-bars" aria-label={t("Day total")}>
            <ul>
                {NUTRIENT_ROWS.map(b => {
                    const value = totals[b.key];
                    const target = targets?.[b.key] ?? null;
                    const show = b.key === "kcal" ? formatKcal : formatGrams;
                    const unit = b.key === "kcal" ? " kcal" : " g";
                    const extra = b.key === "kcal" && left != null ? `, ${left >= 0 ? t("{value} kcal left", { value: formatKcal(left) }) : t("{value} kcal over", { value: formatKcal(-left) })}` : "";
                    return (
                        <li key={b.key} className={`food-bars-item ${b.cls}`}>
                            <span className="sr-only">{`${b.label}: ${show(value)}${target != null ? t(" of {value}", { value: show(target) }) : ""}${unit}${extra}`}</span>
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
            {targets?.dayKind && <p className="food-left food-left-unset"><span className="food-muted">{t("{dayKind} day · {value} kcal", { dayKind: targets.dayKind, value: formatKcal(targets.kcal) })}</span></p>}
            {foot && <div className="food-bars-foot">{foot}</div>}
        </section>
    );
}

export default DayBars;
