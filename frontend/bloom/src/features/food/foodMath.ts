import { calorieTarget, macroTargets, type Goal } from "../../utils/bodyMath.ts";
import type { FoodEntryData, MacroSplit, NutrientsData, NutritionGoalData, ServingSizeData } from "./types.ts";
import {t} from "../../i18n/index.ts";

/** Accepts "150", "1.5" and "1,5"; empty is null, junk is NaN. */
export function parseAmount(v: string): number | null {
    const thing = v.trim().replace(",", ".");
    if (thing === "") return null;
    return /^\d+(\.\d+)?$/.test(thing) || /^\.\d+$/.test(thing) ? Number(thing) : NaN;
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

const MEASURES = ["cup", "tbsp", "tsp", "oz", "ml", "pint", "bowl", "glass", "mug", "pack", "package", "can"];

/**
 * The portion the amount opens on: one of the thing itself ("1 wrap", "≈ 1 cherry tomato", "1 medium") before a measure
 * ("1 cup, sliced"), so "6" means six tomatoes, not six cups. A food with only measures opens on the first one.
 */
export function defaultServing(servings: readonly ServingSizeData[]): ServingSizeData | undefined {
    return servings.find(s => !MEASURES.some(m => new RegExp(`\\b${m}\\b`, "i").test(s.name))) ?? servings[0];
}

/** The server's limits for a food's portions (Food.MaxServings, ServingSize). */
export const MAX_PORTIONS = 10;
export const MAX_PORTION_NAME = 40;
const MAX_PORTION_GRAMS = 5000;

/** A new portion as typed ("witte pens", "100") for a food that has `existing`, or why it can't be added. */
export function newPortion(name: string, grams: string, existing: readonly ServingSizeData[]): { portion: ServingSizeData } | { error: string } {
    const n = name.trim();
    const g = parseAmount(grams);
    if (existing.length >= MAX_PORTIONS) return { error: t("A food can have at most {MAX_PORTIONS} portions.", { MAX_PORTIONS }) };
    if (!n) return { error: t("Give the portion a name, e.g. “piece”.") };
    if (n.length > MAX_PORTION_NAME) return { error: t("A portion's name is at most {MAX_PORTION_NAME} characters.", { MAX_PORTION_NAME }) };
    if (existing.some(s => s.name.toLowerCase() === n.toLowerCase())) return { error: t("This food already has a portion called “{n}”.", { n }) };
    if (g === null || Number.isNaN(g) || round1(g) <= 0) return { error: t("Enter what one portion weighs in grams.") };
    if (g > MAX_PORTION_GRAMS) return { error: t("A portion weighs at most {MAX_PORTION_GRAMS} g.", { MAX_PORTION_GRAMS }) };
    return { portion: { name: n, grams: round1(g) } };
}

const num = (n: number) => n.toLocaleString("en-GB", { maximumFractionDigits: 1 });

/**
 * "2 slice (60 g)" (MacroFactor's way), "150 g", "Quick add", or for an imported entry its amount and where it came from (just the
 * amount with `source: false`, where a badge says where it's from).
 */
/**
 * "1 wrap" with a count: "1 wrap" stays, three of them read "3 × wrap" (an estimate keeps its "≈"). A name that doesn't
 * start with "1" ("medium", "serving") is just put after the count, as it always was. Names are translated.
 */
export function servingLabel(name: string, count: number): string {
    const m = /^(≈ )?1 (.+)$/.exec(name);
    if (!m) return `${num(count)} ${name}`;
    const rest = t(`${m[1] ?? ""}1 ${m[2]}`);
    return count === 1 ? rest : `${m[1] ?? ""}${num(count)} × ${rest.replace(/^(≈ )?1 /, "")}`;
}

export function describeAmount(
    e: Pick<FoodEntryData, "grams" | "servingName" | "servingCount" | "foodId" | "imported" | "amount">, { source = true } = {},
): string {
    if (e.imported) {
        const amount = e.grams == null ? null
            : e.servingName && e.servingCount ? `${servingLabel(e.servingName, e.servingCount)} (${num(e.grams)} g)` : `${num(e.grams)} g`;
        if (!source) return amount ?? "Imported";
        return amount ? `${amount} · MacroFactor` : "MacroFactor";
    }
    if (e.foodId == null || e.grams == null) return e.amount ?? t("Quick add");
    if (e.servingName && e.servingCount) return `${servingLabel(e.servingName, e.servingCount)} (${num(e.grams)} g)`;
    return `${num(e.grams)} g`;
}

/** How much to buy: "3 × medium (354 g)", "1.5 kg"; nothing when no amount was planned. */
export function shoppingAmount(i: { grams: number | null; servingName: string | null; servingCount: number | null }): string {
    if (i.grams == null) return "";
    const weight = i.grams >= 1000 ? `${num(Math.round(i.grams / 10) / 100)} kg` : `${Math.ceil(i.grams)} g`;
    return i.servingName && i.servingCount ? `${servingLabel(i.servingName, Math.round(i.servingCount * 10) / 10)} (${weight})` : weight;
}

/** Whole calories with a thousands separator: "1,240". */
export const formatKcal = (kcal: number) => Math.round(kcal).toLocaleString("en-US");

/** Millilitres of water: "250 ml". */
export const formatMl = (ml: number) => `${Math.round(ml)} ml`;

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

/** A weight goal as it reads in a sentence ("your goal of losing 0.5% a week"). */
export const GOAL_LABEL: Record<string, string> = { Lose: "losing", Maintain: "maintaining", Gain: "gaining" };

/** Fat's share of the calories per split, as the weekly check-in has it (`CheckInMath.FatShare`). */
const FAT_SHARE: Record<MacroSplit, number> = { Balanced: 0.25, LowFat: 0.2, LowCarb: 0.4 };

/** What a suggestion needs from the weekly goal; none is maintain. */
type SuggestGoal = Pick<NutritionGoalData, "goal" | "ratePct" | "proteinPerKg" | "split">;

/**
 * Targets Bloom suggests in the targets dialog (#122), with the weekly check-in's maths (`CheckInMath.cs`): from your
 * expenditure, calories ± your goal's rate × weight × 7,700 / 7, never under resting energy × 1.1; from calories you
 * typed, just the macros for them. Macros as the check-in splits them: protein by g/kg, fat by the split, carbs the rest.
 */
export function suggestTargets(p: { kcal: number; weightKg: number; goal?: SuggestGoal | null; bmrKcal?: number | null; fromExpenditure?: boolean }) {
    const g = p.goal ?? null;
    const signedRate = !g || g.goal === "Maintain" ? 0 : g.goal === "Lose" ? -g.ratePct : g.ratePct;
    const target = p.fromExpenditure
        ? calorieTarget({ tdee: p.kcal, bmr: p.bmrKcal ?? 0, weightKg: p.weightKg, ratePctPerWeek: signedRate })
        : { kcal: Math.round(p.kcal / 10) * 10, delta: 0, capped: false };
    const goal: Goal = g?.goal === "Lose" ? "lose" : g?.goal === "Gain" ? "gain" : "maintain";
    const { proteinG, carbsG, fatG } = macroTargets({
        kcal: target.kcal, weightKg: p.weightKg, goal, proteinPerKg: g?.proteinPerKg ?? undefined, fatShare: FAT_SHARE[g?.split ?? "Balanced"],
    });
    return { kcal: target.kcal, proteinG, carbsG, fatG, deltaKcal: Math.round(target.kcal - Math.round(p.kcal / 10) * 10), floored: target.capped };
}

/**
 * Names the databases shout ("CHICK-FIL-A, hash browns", "APPLEBEE'S") in normal case: a word in capitals with four or
 * more letters becomes Title case, each part after a hyphen too ("Chick-Fil-A"). Short acronyms (BBQ, UK) stay.
 */
export function calmCaps(name: string): string {
    return name.replace(/[\p{L}'’-]+/gu, word => {
        const letters = word.replace(/[^\p{L}]/gu, "");
        if (letters.length < 4 || letters !== letters.toUpperCase() || letters === letters.toLowerCase() || word === "USDA") return word;
        return word.toLowerCase().replace(/(^|-)(\p{L})/gu, (_, sep: string, c: string) => sep + c.toUpperCase());
    });
}
