import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FoodData } from "./types.ts";

const api = vi.hoisted(() => ({ getFoods: vi.fn(), createFood: vi.fn(), saveDatabaseFood: vi.fn() }));
vi.mock("./api.ts", () => api);

import { buildRecipeFile, readRecipeFile } from "./recipeShare.ts";
import { saveRowFoods } from "./recipeDraft.ts";
import { rowGrams } from "./editorRows.ts";

const n = (kcal: number) => ({ kcal, proteinG: 1, carbsG: 2, fatG: 3, fibreG: null, other: {} });
const food = (id: string, name: string, patch: Partial<FoodData> = {}): FoodData =>
    ({ id, name, brand: null, per100G: n(100), servings: [], source: "Manual", externalId: null, recipe: null, icon: null, ...patch });
const onion = food("id-onion", "Onion", { source: "Generic", externalId: "usda:1", servings: [{ name: "1 medium", grams: 110 }] });
const sauce = food("id-sauce", "Mum's sauce");
const stew = food("id-stew", "Stew", {
    source: "Recipe",
    recipe: {
        ingredients: [
            { foodId: onion.id, name: "Onion", grams: 220, per100G: n(100), servingName: "1 medium", servingCount: 2 },
            { foodId: sauce.id, name: "Mum's sauce", grams: 50, per100G: n(100) },
            { foodId: "id-gone", name: "Gone", grams: 30, per100G: n(7) },
        ],
        cookedGrams: 250, servings: 2, totalGrams: 250, description: "Warm.", steps: ["Boil."],
    },
});
const fileOf = (body: unknown) => new File([typeof body === "string" ? body : JSON.stringify(body)], "r.json");

beforeEach(() => {
    vi.resetAllMocks();
    api.getFoods.mockResolvedValue([]);
    api.saveDatabaseFood.mockResolvedValue({ ...onion, id: "new-onion" });
    api.createFood.mockImplementation((b: { name: string }) => Promise.resolve(food(`new-${b.name}`, b.name)));
});

describe("share a recipe", () => {
    it("holds the recipe with its foods, and none of your ids", () => {
        const json = JSON.stringify(buildRecipeFile(stew, [onion, sauce]));
        expect(json).not.toContain("id-");
        expect(json).toContain("usda:1");
    });

    it("comes out the same on the other side, its foods saved with the recipe", async () => {
        const draft = await readRecipeFile(fileOf(buildRecipeFile(stew, [onion, sauce])));
        expect(draft).toMatchObject({ name: "Stew", description: "Warm.", steps: ["Boil."], cookedGrams: 250, servings: 2 });
        expect(draft.rows.map(r => [r.name, r.foodId, rowGrams(r), r.unit])).toEqual(
            [["Onion", null, 220, "1 medium"], ["Mum's sauce", null, 50, ""], ["Gone", null, 30, ""]]);

        const saved = await saveRowFoods(draft.rows, () => {});
        expect(saved.map(r => r.foodId)).toEqual(["new-onion", "new-Mum's sauce", "new-Gone"]);
        expect(api.saveDatabaseFood).toHaveBeenCalledOnce();
    });

    it("uses your own food when you have the same one", async () => {
        api.getFoods.mockResolvedValue([sauce]);
        const draft = await readRecipeFile(fileOf(buildRecipeFile(stew, [onion, sauce])));
        expect((await saveRowFoods(draft.rows, () => {}))[1].foodId).toBe("id-sauce");
    });

    it.each([
        ["not JSON", "nope", "isn't a Bloom recipe"],
        ["another file", { format: "bloom.template", version: 1 }, "isn't a Bloom recipe"],
        ["a newer version", { format: "bloom.recipe", version: 2 }, "newer version"],
        ["a broken food", { format: "bloom.recipe", version: 1, name: "X", ingredients: [{ grams: 5, food: { name: "Y" } }] }, "isn't a Bloom recipe"],
    ])("refuses %s", async (_, body, message) => {
        await expect(readRecipeFile(fileOf(body))).rejects.toThrow(message);
    });
});
