import { useState } from "react";
import type { NutrientsData, NutritionTargetsData } from "../types.ts";
import { addNutrients, fill, formatKcal } from "../foodMath.ts";
import { MACROS, NUTRIENT_ROWS } from "./Macro.tsx";
import Segmented from "../../../components/general/Segmented.tsx";
import {t} from "../../../i18n/index.ts";

const grams1 = (g: number) => (Math.round(g * 10) / 10).toLocaleString("en-GB");

/**
 * Calories big, then each macro with the share of the calories it brings, all in the same type (MacroFactor's food
 * header). The same block heads the amount step of the add sheet and a logged food, so picking and editing look alike.
 */
export function FoodFacts({ n }: { n: NutrientsData }) {
    const macroKcal = MACROS.reduce((sum, m) => sum + n[m.key] * m.kcalPerG, 0);
    return (
        <dl className="food-facts" aria-live="polite">
            <div className="food-facts-kcal"><dt>{t("Calories")}</dt><dd><b>{formatKcal(n.kcal)}</b></dd></div>
            {MACROS.map(m => {
                const share = macroKcal > 0 ? Math.round((n[m.key] * m.kcalPerG / macroKcal) * 100) : 0;
                return (
                    // MacroFactor's column: the share of the calories as a pill on top, the grams, the name under them.
                    <div key={m.key} className={`food-facts-macro ${m.cls}`}>
                        <dt>{m.label}</dt>
                        <dd className="food-facts-amount"><b>{grams1(n[m.key])}</b><span className="sr-only"> g</span></dd>
                        <dd className="food-facts-share">{share}%<span className="sr-only">{" "}{t("of calories")}</span></dd>
                    </div>
                );
            })}
        </dl>
    );
}

/** A two-way switch (Plate | Day, Food | Day): the shared segmented control, compact. */
export function ScopeSwitch<T extends string>(props: {
    label: string;
    options: readonly { value: T; label: string }[];
    value: T;
    onChange: (value: T) => void;
}) {
    return <Segmented {...props} size="sm" className="food-scope" />;
}

const RING_R = 18.5;
const RING_C = 2 * Math.PI * RING_R;

/**
 * MacroFactor's "Impact on targets": a ring per nutrient, how much of the day's target this food is (Food), or where
 * the day ends up with it (Day). `day` is the rest of the day without this food. Without targets the rings show the
 * food's share of the day instead, so the section is never empty.
 */
export function TargetImpact({ n, day, targets }: { n: NutrientsData; day: NutrientsData; targets: NutritionTargetsData | null }) {
    const [scope, setScope] = useState<"food" | "day">("food");
    const withFood = addNutrients(day, n);
    const shown = scope === "food" ? n : withFood;
    return (
        <section className="food-impact" aria-labelledby="food-impact-heading">
            <div className="food-section-head">
                <h3 id="food-impact-heading" className="food-section-title">{targets ? t("Impact on targets") : t("Share of the day")}</h3>
                {targets && <ScopeSwitch label={t("Show")} value={scope} onChange={setScope}
                    options={[{ value: "food", label: t("Food") }, { value: "day", label: t("Day") }]} />}
            </div>
            <ul>
                {NUTRIENT_ROWS.map(r => {
                    const whole = targets ? targets[r.key] : withFood[r.key];
                    const value = targets ? shown[r.key] : n[r.key];
                    const share = whole > 0 ? value / whole : 0;
                    return (
                        <li key={r.key} className={`food-impact-item ${r.cls}`}>
                            <span className="food-impact-ring">
                                <svg viewBox="0 0 40 40" aria-hidden>
                                    <circle className="food-impact-track" cx="20" cy="20" r={RING_R} />
                                    {share > 0 && <circle className="food-impact-fill" cx="20" cy="20" r={RING_R}
                                        strokeDasharray={`${RING_C * fill(value, whole)} ${RING_C}`} transform="rotate(-90 20 20)" />}
                                </svg>
                                <b>{Math.round(share * 100)}%</b>
                            </span>
                            <span>{r.label}</span>
                        </li>
                    );
                })}
            </ul>
        </section>
    );
}
