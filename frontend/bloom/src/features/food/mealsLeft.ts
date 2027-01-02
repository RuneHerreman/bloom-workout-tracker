import type { NextMealData } from "./types.ts";
import { formatKcal } from "./foodMath.ts";
import {t} from "../../i18n/index.ts";

export interface MealsLeftText {
    /** Bold lead: "2 meals left". */
    headline: string;
    /** After the dot: "next around 19:00: ~850 kcal, 50 g protein". */
    detail: string;
    /** Local hour of the next meal, where Add food opens; null when nothing is left. */
    hour: number | null;
}

const time = (iso: string) => {
    const d = new Date(iso);
    return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};

/** The line under the day's bars (#179). Never negative, never alarming: over target just says nothing is left. */
export function mealsLeftText(plan: NextMealData): MealsLeftText {
    const [next] = plan.meals;
    if (!next) return { headline: t("Nothing left today"), detail: t("you've reached today's calories"), hour: null };
    const amount = t("~{value} kcal, {proteinG} g protein", { value: formatKcal(next.kcal), proteinG: next.proteinG });
    const hour = new Date(next.time).getHours();
    if (next.snack) return { headline: t("A snack left"), detail: amount, hour };
    // Every usual meal is past but a lot is left: say how much, not how many meals.
    if (next.share === 0) return { headline: t("{value} kcal left", { value: formatKcal(next.kcal) }), detail: t("{proteinG} g protein", { proteinG: next.proteinG }), hour };
    const n = plan.meals.length;
    return { headline: t("{n} {value} left", { n, value: n === 1 ? t("meal") : t("meals") }), detail: t("next around {value}: {amount}", { value: time(next.time), amount }), hour };
}
