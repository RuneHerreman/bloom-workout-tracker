import { describe, expect, it } from "vitest";
import { mealLine, mealRows, rowGrams, rowNutrients, rowsValid } from "./editorRows.ts";
import type { FoodData, SavedMealData } from "./types.ts";

const bread: FoodData = {
    id: "bread", name: "Bread", brand: null, per100G: { kcal: 250, proteinG: 9, carbsG: 45, fatG: 3 },
    servings: [{ name: "slice", grams: 40 }], source: "Manual", externalId: null,
};
const coffee = { kcal: 5, proteinG: 0, carbsG: 1, fatG: 0 };
const meal: SavedMealData = {
    id: "m", name: "Toast", totals: coffee,
    items: [
        { foodId: "bread", name: "Bread", brand: null, grams: 80, servingName: "slice", servingCount: 2, nutrients: coffee },
        { foodId: null, name: "Coffee", brand: null, grams: null, servingName: null, servingCount: null, nutrients: coffee },
    ],
};

describe("meal editor rows", () => {
    it("shows a food in the portion it was entered in, at its current values", () => {
        const [row] = mealRows(meal, [bread]);
        expect([row.unit, row.quantity, rowGrams(row)]).toEqual(["slice", "2", 80]);
        expect(rowNutrients(row).kcal).toBe(200);
        expect(mealLine({ ...row, quantity: "3" })).toEqual({ foodId: "bread", grams: 120, servingName: "slice", servingCount: 3 });
    });

    it("keeps a quick add and a deleted food as they were", () => {
        const rows = mealRows(meal, []);
        expect(rows.map(mealLine)).toEqual([{ keep: 0 }, { keep: 1 }]);
        expect(rows.map(rowNutrients)).toEqual([coffee, coffee]);
        expect(rowsValid(rows)).toBe(true);
    });

    it("refuses an amount that isn't one", () => {
        const [row] = mealRows(meal, [bread]);
        expect(rowsValid([{ ...row, quantity: "" }])).toBe(false);
    });
});
