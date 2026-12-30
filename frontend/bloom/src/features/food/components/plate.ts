import type { FoodData, FoodEntryData, LogFoodEntryBody, MealIdeaFood, ParsedGenericData, ProductData } from "../types.ts";
import { formatKcal, gramsFor, nutrientsFor, type AmountUnit } from "../foodMath.ts";
import {t} from "../../../i18n/index.ts";

/** Something on the plate: what to send, and how it shows meanwhile. Logged together, at the sheet's time. */
export interface PlateItem {
    key: string;
    body: Omit<LogFoodEntryBody, "clientId" | "loggedAt">;
    preview: Omit<FoodEntryData, "id" | "clientId" | "loggedAt">;
    /** The food it's an amount of, to change that amount from the plate; quick adds have none. */
    food?: FoodData;
    /** A generic food from a description (#218): the others it could have been. It's saved to your foods on Log. */
    generic?: { said: string; matches: ParsedGenericData[]; index: number };
    /** A product or generic food not in your foods yet: it's saved once it's really used, not when you look at it. */
    product?: ProductData;
    /** One of your own foods from a description: the others of yours that fit the words, to swap to. */
    others?: { said: string; foods: FoodData[] };
}

/** How many items are on the plate and their calories. */
export interface PlateSum { count: number; kcal: number }

let plateKeys = 0;
export const plateItem = (body: PlateItem["body"], preview: PlateItem["preview"], food?: FoodData): PlateItem => ({ key: `p${++plateKeys}`, body, preview, food });

/** An amount of a food as a plate item: grams, or a count of one of its servings. */
export function foodItem(food: FoodData, quantity: number, unit: AmountUnit): PlateItem {
    const grams = gramsFor(quantity, unit);
    const serving = unit.kind === "serving" ? { servingName: unit.serving.name, servingCount: quantity } : { servingName: null, servingCount: null };
    return plateItem({ foodId: food.id, grams, ...serving },
        { name: food.name, brand: food.brand, foodId: food.id, grams, ...serving, nutrients: nutrientsFor(food.per100G, grams), per100G: food.per100G }, food);
}

export const isQuickFood = (food: FoodData) => food.source === "QuickAdd";

/** A quick add you repeat, as a quick add again: `grams` is its share of the last time, 100 being all of it. */
export function quickItem(food: FoodData, grams: number): PlateItem {
    const nutrients = nutrientsFor(food.per100G, grams);
    return plateItem({ name: food.name, nutrients }, {
        name: food.name, brand: null, foodId: null, grams: null, servingName: null, servingCount: null, nutrients, per100G: null,
    });
}

/** A meal idea's food as the product it is in the food data. */
export const ideaProduct = (idea: MealIdeaFood): ProductData => ({
    externalId: idea.externalId, source: "Generic", dataset: null, name: idea.name, brand: null,
    per100G: { ...idea.per100G, fibreG: idea.per100G.fibreG ?? null }, servings: [], complete: true,
});

/** "Log 2 foods · 594 kcal": what the log button will do, counted with the food in the form when it's filled in. */
export function logLabel(count: number, kcal: number): string {
    return count === 0 ? t("Log food") : t("Log {count} {value} · {value2} kcal", { count, value: count === 1 ? "food" : "foods", value2: formatKcal(kcal) });
}
