import type { NextMealData } from "./types.ts";
import { formatKcal } from "./foodMath.ts";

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
    if (!next) return { headline: "Nothing left today", detail: "you've reached today's calories", hour: null };
    const amount = `~${formatKcal(next.kcal)} kcal, ${next.proteinG} g protein`;
    const hour = new Date(next.time).getHours();
    if (next.snack) return { headline: "A snack left", detail: amount, hour };
    const n = plan.meals.length;
    return { headline: `${n} ${n === 1 ? "meal" : "meals"} left`, detail: `next around ${time(next.time)}: ${amount}`, hour };
}
