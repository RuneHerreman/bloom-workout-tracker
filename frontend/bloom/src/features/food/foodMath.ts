import type { FoodEntryData, MealName, NutrientsData, ServingSizeData } from "../../assets/js/data/apiTypes.ts";

/** Meals in the order a day goes. */
export const MEALS: readonly MealName[] = ["Breakfast", "Lunch", "Dinner", "Snacks"];

/** The meal to suggest for a new entry, by the time of day it's logged. */
export function mealForHour(hour: number): MealName {
    if (hour < 11) return "Breakfast";
    if (hour < 15) return "Lunch";
    if (hour < 21) return "Dinner";
    return "Snacks";
}

/** Accepts "150", "1.5" and "1,5"; empty is null, junk is NaN. */
export function parseAmount(v: string): number | null {
    const t = v.trim().replace(",", ".");
    if (t === "") return null;
    return /^\d+(\.\d+)?$/.test(t) || /^\.\d+$/.test(t) ? Number(t) : NaN;
}

const round1 = (n: number) => Math.round(n * 10) / 10;

export const ZERO: NutrientsData = { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0, fibreG: null };

/** What `grams` of a food with these per-100 g values holds, rounded like the server (one decimal). */
export function nutrientsFor(per100G: NutrientsData, grams: number): NutrientsData {
    const f = grams / 100;
    return {
        kcal: round1(per100G.kcal * f),
        proteinG: round1(per100G.proteinG * f),
        carbsG: round1(per100G.carbsG * f),
        fatG: round1(per100G.fatG * f),
        fibreG: per100G.fibreG == null ? null : round1(per100G.fibreG * f),
    };
}

export function addNutrients(a: NutrientsData, b: NutrientsData): NutrientsData {
    return {
        kcal: round1(a.kcal + b.kcal),
        proteinG: round1(a.proteinG + b.proteinG),
        carbsG: round1(a.carbsG + b.carbsG),
        fatG: round1(a.fatG + b.fatG),
        fibreG: a.fibreG == null && b.fibreG == null ? null : round1((a.fibreG ?? 0) + (b.fibreG ?? 0)),
    };
}

export const sumNutrients = (list: NutrientsData[]) => list.reduce(addNutrients, ZERO);

/** Entries per meal, each meal in logging order. Every meal is present, possibly empty. */
export function groupByMeal<E extends Pick<FoodEntryData, "meal">>(entries: readonly E[]): Record<MealName, E[]> {
    const groups = Object.fromEntries(MEALS.map(m => [m, [] as E[]])) as Record<MealName, E[]>;
    for (const e of entries) groups[e.meal]?.push(e);
    return groups;
}

/** A unit to enter an amount in: grams, or one of the food's serving sizes. */
export type AmountUnit = { kind: "grams" } | { kind: "serving"; serving: ServingSizeData };

export function gramsFor(quantity: number, unit: AmountUnit): number {
    return unit.kind === "grams" ? quantity : round1(quantity * unit.serving.grams);
}

const num = (n: number) => n.toLocaleString("en-GB", { maximumFractionDigits: 1 });

/** "2 × slice · 60 g", "150 g", or "Quick add". */
export function describeAmount(e: Pick<FoodEntryData, "grams" | "servingName" | "servingCount" | "foodId">): string {
    if (e.foodId == null || e.grams == null) return "Quick add";
    if (e.servingName && e.servingCount) return `${num(e.servingCount)} × ${e.servingName} · ${num(e.grams)} g`;
    return `${num(e.grams)} g`;
}

/** Whole calories with a thousands separator: "1,240". */
export const formatKcal = (kcal: number) => Math.round(kcal).toLocaleString("en-US");

/** Whole grams: "62". */
export const formatGrams = (g: number) => String(Math.round(g));

/** How full a bar is (0..1). Over target is simply a full bar: no warnings, no red. */
export function fill(value: number, target: number | null | undefined): number {
    if (!target || target <= 0) return 0;
    return Math.max(0, Math.min(1, value / target));
}
