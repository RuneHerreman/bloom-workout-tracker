import { describe, expect, it } from "vitest";
import type { FoodData } from "../food/types.ts";
import { carbPicks, gelOptions } from "./foodPicks.ts";

const food = (name: string, carbsG: number, kcal: number, grams?: number): FoodData => ({
    id: name, name, brand: null, source: "Manual", externalId: null,
    per100G: { kcal, carbsG, proteinG: 3, fatG: 1 }, servings: grams ? [{ name: "piece", grams }] : [],
});

describe("food picks", () => {
    const foods = [food("Gel", 65, 260, 40), food("Rice", 28, 130), food("Cheese", 1, 400)];

    it("offers a portion of 10 to 80 g carbs as a gel", () => {
        expect(gelOptions(foods)).toEqual([{ id: "Gel", name: "Gel", grams: 26 }]);
    });

    it("fills a meal from carb foods, not gels, in edible amounts", () => {
        expect(carbPicks(70, [], foods)).toEqual([{ name: "Rice", grams: 250 }]);
        expect(carbPicks(560, [], foods)).toEqual([]);
    });
});
