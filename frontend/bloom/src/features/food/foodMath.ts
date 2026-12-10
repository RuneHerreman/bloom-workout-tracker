import { macroTargets, type Goal } from "../../utils/bodyMath.ts";
import type { FoodEntryData, NutrientsData, ServingSizeData, WeightGoal } from "./types.ts";

/** Accepts "150", "1.5" and "1,5"; empty is null, junk is NaN. */
export function parseAmount(v: string): number | null {
    const t = v.trim().replace(",", ".");
    if (t === "") return null;
    return /^\d+(\.\d+)?$/.test(t) || /^\.\d+$/.test(t) ? Number(t) : NaN;
}

const round1 = (n: number) => Math.round(n * 10) / 10;
const round2 = (n: number) => Math.round(n * 100) / 100;

/** The other nutrients, scaled or summed like the server (two decimals); left off when neither side has any. */
function otherOf(list: (Record<string, number> | null | undefined)[], factor = 1): { other?: Record<string, number> } {
    const known = list.filter((o): o is Record<string, number> => o != null && Object.keys(o).length > 0);
    if (known.length === 0) return {};
    const sum: Record<string, number> = {};
    for (const o of known) for (const [k, v] of Object.entries(o)) sum[k] = (sum[k] ?? 0) + v * factor;
    return { other: Object.fromEntries(Object.entries(sum).map(([k, v]) => [k, round2(v)])) };
}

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
        ...otherOf([per100G.other], f),
    };
}

export function addNutrients(a: NutrientsData, b: NutrientsData): NutrientsData {
    return {
        kcal: round1(a.kcal + b.kcal),
        proteinG: round1(a.proteinG + b.proteinG),
        carbsG: round1(a.carbsG + b.carbsG),
        fatG: round1(a.fatG + b.fatG),
        fibreG: a.fibreG == null && b.fibreG == null ? null : round1((a.fibreG ?? 0) + (b.fibreG ?? 0)),
        ...otherOf([a.other, b.other]),
    };
}

export const sumNutrients = (list: NutrientsData[]) => list.reduce(addNutrients, ZERO);

/** A unit to enter an amount in: grams, or one of the food's serving sizes. */
export type AmountUnit = { kind: "grams" } | { kind: "serving"; serving: ServingSizeData };

export function gramsFor(quantity: number, unit: AmountUnit): number {
    return unit.kind === "grams" ? quantity : round1(quantity * unit.serving.grams);
}

/** The server's limits for a food's portions (Food.MaxServings, ServingSize). */
export const MAX_PORTIONS = 10;
export const MAX_PORTION_NAME = 40;
const MAX_PORTION_GRAMS = 5000;

/** A new portion as typed ("witte pens", "100") for a food that has `existing`, or why it can't be added. */
export function newPortion(name: string, grams: string, existing: readonly ServingSizeData[]): { portion: ServingSizeData } | { error: string } {
    const n = name.trim();
    const g = parseAmount(grams);
    if (existing.length >= MAX_PORTIONS) return { error: `A food can have at most ${MAX_PORTIONS} portions.` };
    if (!n) return { error: "Give the portion a name, e.g. “piece”." };
    if (n.length > MAX_PORTION_NAME) return { error: `A portion's name is at most ${MAX_PORTION_NAME} characters.` };
    if (existing.some(s => s.name.toLowerCase() === n.toLowerCase())) return { error: `This food already has a portion called “${n}”.` };
    if (g === null || Number.isNaN(g) || round1(g) <= 0) return { error: "Enter what one portion weighs in grams." };
    if (g > MAX_PORTION_GRAMS) return { error: `A portion weighs at most ${MAX_PORTION_GRAMS} g.` };
    return { portion: { name: n, grams: round1(g) } };
}

const num = (n: number) => n.toLocaleString("en-GB", { maximumFractionDigits: 1 });

/**
 * "2 slice (60 g)" (MacroFactor's way), "150 g", "Quick add", or for an imported entry its amount and where it came from (just the
 * amount with `source: false`, where a badge says where it's from).
 */
export function describeAmount(
    e: Pick<FoodEntryData, "grams" | "servingName" | "servingCount" | "foodId" | "imported">, { source = true } = {},
): string {
    if (e.imported) {
        const amount = e.grams == null ? null
            : e.servingName && e.servingCount ? `${num(e.servingCount)} ${e.servingName} (${num(e.grams)} g)` : `${num(e.grams)} g`;
        if (!source) return amount ?? "Imported";
        return amount ? `${amount} · MacroFactor` : "MacroFactor";
    }
    if (e.foodId == null || e.grams == null) return "Quick add";
    if (e.servingName && e.servingCount) return `${num(e.servingCount)} ${e.servingName} (${num(e.grams)} g)`;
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

/**
 * What 100 g of a recipe holds: its ingredients' nutrients together, spread over `totalGrams` (the cooked weight, or
 * the ingredients' weight). The server works it out the same way (Food.RecipePer100G), rounded to one decimal.
 */
export function recipePer100G(ingredients: readonly { per100G: NutrientsData; grams: number }[], totalGrams: number): NutrientsData {
    const sum = sumNutrients(ingredients.map(i => nutrientsFor(i.per100G, i.grams)));
    return nutrientsFor(sum, 100 * 100 / totalGrams);
}

/**
 * Targets to start from in the targets dialog (#122): the calories (the expenditure estimate, rounded to 10, or what
 * was typed) with the macro calculator's split for your weight and goal. Maintain when there's no goal.
 */
export function suggestTargets(p: { kcal: number; weightKg: number; goal?: WeightGoal | null; proteinPerKg?: number | null }) {
    const kcal = Math.round(p.kcal / 10) * 10;
    const goal: Goal = p.goal === "Lose" ? "lose" : p.goal === "Gain" ? "gain" : "maintain";
    const { proteinG, carbsG, fatG } = macroTargets({ kcal, weightKg: p.weightKg, goal, proteinPerKg: p.proteinPerKg ?? undefined });
    return { kcal, proteinG, carbsG, fatG };
}
