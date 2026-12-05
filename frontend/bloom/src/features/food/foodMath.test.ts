import { describe, expect, it } from "vitest";
import { addNutrients, describeAmount, fill, formatKcal, gramsFor, groupByMeal, mealForHour, nutrientsFor, parseAmount, sumNutrients } from "./foodMath.ts";

const bread = { kcal: 250, proteinG: 10, carbsG: 40, fatG: 4, fibreG: 7 };

describe("foodMath", () => {
    it("scales per-100 g values to an amount, rounded to one decimal like the server", () => {
        expect(nutrientsFor(bread, 30)).toEqual({ kcal: 75, proteinG: 3, carbsG: 12, fatG: 1.2, fibreG: 2.1 });
        expect(nutrientsFor({ ...bread, fibreG: null }, 150).fibreG).toBeNull();
    });

    it("adds nutrients, keeping fibre unknown only when both sides don't know it", () => {
        const noFibre = { kcal: 100, proteinG: 1, carbsG: 1, fatG: 1, fibreG: null };
        expect(addNutrients(noFibre, noFibre).fibreG).toBeNull();
        expect(addNutrients(noFibre, { ...noFibre, fibreG: 3 }).fibreG).toBe(3);
        expect(sumNutrients([bread, bread]).kcal).toBe(500);
        expect(sumNutrients([]).kcal).toBe(0);
    });

    it("parses amounts with a dot or a comma", () => {
        expect(parseAmount("1,5")).toBe(1.5);
        expect(parseAmount(" 150 ")).toBe(150);
        expect(parseAmount("")).toBeNull();
        expect(parseAmount("abc")).toBeNaN();
        expect(parseAmount("-3")).toBeNaN();
    });

    it("turns servings into grams", () => {
        expect(gramsFor(2, { kind: "serving", serving: { name: "slice", grams: 30 } })).toBe(60);
        expect(gramsFor(150, { kind: "grams" })).toBe(150);
    });

    it("groups entries by meal, every meal present, logging order kept", () => {
        const g = groupByMeal([{ meal: "Dinner" as const, id: "a" }, { meal: "Breakfast" as const, id: "b" }, { meal: "Dinner" as const, id: "c" }]);
        expect(Object.keys(g)).toEqual(["Breakfast", "Lunch", "Dinner", "Snacks"]);
        expect(g.Dinner.map(e => e.id)).toEqual(["a", "c"]);
        expect(g.Lunch).toEqual([]);
    });

    it("describes the amount the way it was entered", () => {
        expect(describeAmount({ foodId: "f", grams: 60, servingName: "slice", servingCount: 2 })).toBe("2 × slice · 60 g");
        expect(describeAmount({ foodId: "f", grams: 150, servingName: null, servingCount: null })).toBe("150 g");
        expect(describeAmount({ foodId: null, grams: null, servingName: null, servingCount: null })).toBe("Quick add");
    });

    it("fills a bar up to the target and no further", () => {
        expect(fill(1200, 2400)).toBe(0.5);
        expect(fill(3000, 2400)).toBe(1);
        expect(fill(500, null)).toBe(0);
    });

    it("formats kcal and suggests a meal by the hour", () => {
        expect(formatKcal(1240.4)).toBe("1,240");
        expect([7, 12, 19, 23].map(mealForHour)).toEqual(["Breakfast", "Lunch", "Dinner", "Snacks"]);
    });
});
