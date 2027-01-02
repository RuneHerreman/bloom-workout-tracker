// A recipe someone shared, in the recipe editor: nothing is saved until you save it.
import type { FoodBody, FoodData } from "./types.ts";
import { createFood, getFoods, saveDatabaseFood } from "./api.ts";
import { foodRow, rowGrams, type EditorRow } from "./editorRows.ts";

/** What the editor fills in. */
export interface RecipeDraft {
    name: string;
    icon: string | null;
    description: string;
    steps: string[];
    cookedGrams: number | null;
    servings: number | null;
    rows: EditorRow[];
}

const plain = (food: FoodData): FoodBody =>
    ({ name: food.name, brand: food.brand, per100G: food.per100G, servings: food.servings, icon: food.icon ?? null });

/** A food that may not be yours yet, as a row: saving the recipe saves it to your foods. */
export function draftRow(food: FoodData, save: EditorRow["save"], grams: number, servingName?: string | null, servingCount?: number | null): EditorRow {
    const row = foodRow(food, Math.round(grams * 10) / 10, servingName, servingCount);
    return save ? { ...row, foodId: null, save } : row;
}

const same = (a: string | null | undefined, b: string | null | undefined) => (a ?? "").trim().toLowerCase() === (b ?? "").trim().toLowerCase();

/** Saves the rows' new foods to your foods, one after the other so the same food twice is saved once. `onSaved` keeps what did when a later one fails. */
export async function saveRowFoods(rows: EditorRow[], onSaved: (rows: EditorRow[]) => void): Promise<EditorRow[]> {
    let list = rows;
    for (const row of rows) {
        if (!row.save) continue;
        const { save } = row;
        const food = save.kind === "database" ? await saveDatabaseFood(save.body)
            : (await getFoods()).find(f => !f.recipe && same(f.name, save.food.name) && same(f.brand, save.food.brand) && f.per100G.kcal === save.food.per100G.kcal)
                ?? await createFood(plain(save.food));
        // Saved before under the same id: its portions may have another name by now, its grams don't.
        const unit = food.servings.some(s => s.name === row.unit) ? {} : { unit: "", quantity: String(rowGrams(row) ?? row.quantity) };
        list = list.map(r => (r.key === row.key ? { ...r, ...unit, foodId: food.id, per100G: food.per100G, servings: food.servings, save: undefined } : r));
        onSaved(list);
    }
    return list;
}
