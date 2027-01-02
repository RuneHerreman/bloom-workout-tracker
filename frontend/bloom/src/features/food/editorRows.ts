import type { DatabaseFoodBody, FoodData, NutrientsData, SavedMealData, SavedMealLine, ServingSizeData } from "./types.ts";
import { gramsFor, nutrientsFor, parseAmount, type AmountUnit } from "./foodMath.ts";

/** One food in the recipe or meal editor: a food and how much of it, the amount as typed. */
export interface EditorRow {
    key: string;
    /** Null for a meal's quick add. */
    foodId: string | null;
    name: string;
    brand: string | null;
    icon: string | null;
    /** The food's values per 100 g; null when they aren't known any more, so the amount can't change. */
    per100G: NutrientsData | null;
    servings: ServingSizeData[];
    /** The portion the amount counts; "" = grams. */
    unit: string;
    quantity: string;
    /** A meal item kept exactly as it was (a quick add, a deleted food): its place in the saved meal. */
    keep?: number;
    /** What a kept item adds up to. */
    fixed?: NutrientsData;
    /** Not one of your foods yet (an imported recipe): how it's saved to them when the recipe is. */
    save?: { kind: "database"; body: DatabaseFoodBody } | { kind: "own"; food: FoodData };
}

let keys = 0;
export const rowKey = () => `r${++keys}`;

const MAX_GRAMS = 10_000;

const unitOf = (row: EditorRow): AmountUnit => {
    const serving = row.servings.find(s => s.name === row.unit);
    return serving ? { kind: "serving", serving } : { kind: "grams" };
};

/** The row's weight; null while what's typed isn't a usable amount. */
export function rowGrams(row: EditorRow): number | null {
    const q = parseAmount(row.quantity);
    if (q === null || Number.isNaN(q) || q <= 0) return null;
    const grams = gramsFor(q, unitOf(row));
    return grams > 0 && grams <= MAX_GRAMS ? grams : null;
}

export function rowNutrients(row: EditorRow): NutrientsData {
    if (!row.per100G) return row.fixed!;
    return nutrientsFor(row.per100G, rowGrams(row) ?? 0);
}

/** An amount of a food as a row, in the portion it was entered in when the food still has it. */
export function foodRow(food: FoodData, grams: number, servingName?: string | null, servingCount?: number | null): EditorRow {
    const serving = servingCount ? food.servings.find(s => s.name === servingName) : undefined;
    return {
        key: rowKey(), foodId: food.id, name: food.name, brand: food.brand, icon: food.icon ?? null, per100G: food.per100G,
        servings: food.servings, unit: serving?.name ?? "", quantity: String(serving ? servingCount : grams),
    };
}

/** A recipe's ingredients as rows: current values where the food still exists, else the ones the recipe kept. */
export function recipeRows(recipe: FoodData, foods: readonly FoodData[]): EditorRow[] {
    return (recipe.recipe?.ingredients ?? []).map(i => {
        const food = foods.find(f => f.id === i.foodId);
        if (food) return foodRow(food, i.grams, i.servingName, i.servingCount);
        return {
            key: rowKey(), foodId: i.foodId, name: i.name, brand: null, icon: null, per100G: i.per100G, servings: [],
            unit: "", quantity: String(i.grams),
        };
    });
}

/** A saved meal's foods as rows; a quick add, or a food deleted since, stays as it was. */
export function mealRows(meal: SavedMealData, foods: readonly FoodData[]): EditorRow[] {
    return meal.items.map((item, index) => {
        const food = foods.find(f => f.id === item.foodId);
        if (food && item.grams) return foodRow(food, item.grams, item.servingName, item.servingCount);
        return {
            key: rowKey(), foodId: item.foodId, name: item.name, brand: item.brand, icon: null, per100G: null, servings: [],
            unit: "", quantity: item.grams ? String(item.grams) : "", keep: index, fixed: item.nutrients,
        };
    });
}

/** What to send for a row that has a food and a usable amount. */
export function rowAmount(row: EditorRow): { foodId: string; grams: number; servingName: string | null; servingCount: number | null } {
    const unit = unitOf(row);
    return {
        foodId: row.foodId!,
        grams: Math.round(rowGrams(row)! * 10) / 10,
        servingName: unit.kind === "serving" ? unit.serving.name : null,
        servingCount: unit.kind === "serving" ? parseAmount(row.quantity) : null,
    };
}

export const mealLine = (row: EditorRow): SavedMealLine => (row.keep != null ? { keep: row.keep } : rowAmount(row));

/** Whether every row has an amount that can be saved. */
export const rowsValid = (rows: readonly EditorRow[]) => rows.every(r => r.keep != null || rowGrams(r) !== null);
