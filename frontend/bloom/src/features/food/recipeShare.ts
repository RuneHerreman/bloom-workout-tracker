// Sharing a recipe with another Bloom server as a file, like a template or a program: its foods go along, no ids or history of yours.
import { downloadBlob } from "../export/exportData.ts";
import { MAX_SHARE_BYTES } from "../templates/share.ts";
import { t } from "../../i18n/index.ts";
import type { FoodData, NutrientsData, ServingSizeData } from "./types.ts";
import { draftRow, type RecipeDraft } from "./recipeDraft.ts";

export const RECIPE_FORMAT = "bloom.recipe";
export const RECIPE_VERSION = 1;

interface SharedFood {
    name: string;
    brand: string | null;
    icon: string | null;
    per100G: NutrientsData;
    servings: ServingSizeData[];
    /** Where a product or generic food comes from, so the other side gets the same one; null for a food of your own. */
    origin: { source: "OpenFoodFacts" | "Generic"; externalId: string } | null;
}

export interface SharedRecipeBody {
    format: string;
    version: number;
    name: string;
    icon: string | null;
    description: string | null;
    steps: string[];
    cookedGrams: number | null;
    servings: number | null;
    ingredients: { food: SharedFood; grams: number; servingName: string | null; servingCount: number | null }[];
}

export function buildRecipeFile(recipe: FoodData, foods: readonly FoodData[]): SharedRecipeBody {
    const made = recipe.recipe!;
    return {
        format: RECIPE_FORMAT,
        version: RECIPE_VERSION,
        name: recipe.name,
        icon: recipe.icon ?? null,
        description: made.description ?? null,
        steps: made.steps ?? [],
        cookedGrams: made.cookedGrams ?? null,
        servings: made.servings ?? null,
        // Field by field, so nothing else the server sends along ends up in a file for someone else.
        ingredients: made.ingredients.map(i => {
            const food = foods.find(f => f.id === i.foodId);
            return {
                food: {
                    // Deleted since: what the recipe kept of it.
                    name: food?.name ?? i.name, brand: food?.brand ?? null, icon: food?.icon ?? null, per100G: food?.per100G ?? i.per100G,
                    servings: (food?.servings ?? []).map(s => ({ name: s.name, grams: s.grams })),
                    origin: food?.externalId && (food.source === "OpenFoodFacts" || food.source === "Generic") ? { source: food.source, externalId: food.externalId } : null,
                },
                grams: i.grams, servingName: i.servingName ?? null, servingCount: i.servingCount ?? null,
            };
        }),
    };
}

const filename = (name: string) => `bloom-recipe-${name.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "recipe"}.json`;

/** The phone's share sheet where it takes files, otherwise a download. */
export async function shareRecipe(body: SharedRecipeBody): Promise<"shared" | "downloaded" | "cancelled"> {
    const file = new File([JSON.stringify(body, null, 2)], filename(body.name), { type: "application/json" });
    if (window.matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files: [file] })) {
        try {
            await navigator.share({ files: [file], title: body.name });
            return "shared";
        } catch (e) {
            if ((e as Error).name === "AbortError") return "cancelled";
        }
    }
    downloadBlob(file, file.name);
    return "downloaded";
}

const isNumber = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0;
const isText = (v: unknown): v is string => typeof v === "string" && v.trim() !== "";
const textOrNull = (v: unknown) => (isText(v) ? v : null);
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

function readNutrients(v: unknown): NutrientsData | null {
    if (!isObject(v) || !isNumber(v.kcal) || !isNumber(v.proteinG) || !isNumber(v.carbsG) || !isNumber(v.fatG)) return null;
    const other = isObject(v.other) ? Object.fromEntries(Object.entries(v.other).filter((e): e is [string, number] => isNumber(e[1]))) : {};
    return { kcal: v.kcal, proteinG: v.proteinG, carbsG: v.carbsG, fatG: v.fatG, fibreG: isNumber(v.fibreG) ? v.fibreG : null, other };
}

function readIngredient(v: unknown) {
    const food = isObject(v) && isObject(v.food) ? v.food : null;
    const per100G = readNutrients(food?.per100G);
    if (!isObject(v) || !food || !per100G || !isText(food.name) || !isNumber(v.grams) || v.grams === 0) return null;
    const servings = (Array.isArray(food.servings) ? food.servings : [])
        .flatMap((s: unknown) => (isObject(s) && isText(s.name) && isNumber(s.grams) && s.grams > 0 ? [{ name: s.name, grams: s.grams }] : []));
    const origin = isObject(food.origin) && (food.origin.source === "OpenFoodFacts" || food.origin.source === "Generic") && isText(food.origin.externalId)
        ? { source: food.origin.source as "OpenFoodFacts" | "Generic", externalId: food.origin.externalId } : null;
    const data: FoodData = {
        id: "", name: food.name, brand: textOrNull(food.brand), icon: textOrNull(food.icon), per100G, servings,
        source: origin?.source ?? "Manual", externalId: origin?.externalId ?? null, recipe: null, barcodes: [],
    };
    return draftRow(data,
        origin ? { kind: "database", body: { ...origin, name: data.name, brand: data.brand, per100G, servings } } : { kind: "own", food: data },
        v.grams, textOrNull(v.servingName), isNumber(v.servingCount) ? v.servingCount : null);
}

/** The recipe in a file, for the editor. What the file itself can answer is checked here; the server checks it again on save. */
export async function readRecipeFile(file: File): Promise<RecipeDraft> {
    const notARecipe = () => new Error(t("This isn't a Bloom recipe file."));
    if (file.size > MAX_SHARE_BYTES) throw new Error(t("This file is too large to be a Bloom recipe."));
    let body: unknown;
    try {
        body = JSON.parse(await file.text());
    } catch {
        throw notARecipe();
    }
    if (!isObject(body) || body.format !== RECIPE_FORMAT || typeof body.version !== "number") throw notARecipe();
    if (body.version > RECIPE_VERSION) throw new Error(t("This file comes from a newer version of Bloom. Update your server to import it."));
    if (!isText(body.name) || !Array.isArray(body.ingredients)) throw notARecipe();
    const rows = body.ingredients.map(readIngredient);
    if (rows.length === 0 || rows.some(r => r === null)) throw notARecipe();
    return {
        name: body.name, icon: textOrNull(body.icon), description: textOrNull(body.description) ?? "",
        steps: Array.isArray(body.steps) ? body.steps.filter(isText) : [],
        cookedGrams: isNumber(body.cookedGrams) && body.cookedGrams > 0 ? body.cookedGrams : null,
        servings: isNumber(body.servings) && body.servings > 0 ? body.servings : null,
        rows: rows.filter(r => r !== null),
    };
}

/** Asks for a recipe file; null when none was picked. */
export function pickRecipeFile(): Promise<File | null> {
    return new Promise(resolve => {
        const input = document.createElement("input");
        input.type = "file";
        input.accept = ".json,application/json";
        input.onchange = () => resolve(input.files?.[0] ?? null);
        input.oncancel = () => resolve(null);
        input.click();
    });
}
