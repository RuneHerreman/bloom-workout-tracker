import { describe, expect, it } from "vitest";
import { addNutrients, calmCaps, describeAmount, fill, defaultServing, formatKcal, gramsFor, newPortion, servingLabel, nutrientsFor, parseAmount, recipePer100G, suggestTargets, sumNutrients } from "./foodMath.ts";
import { macroTargets } from "../../utils/bodyMath.ts";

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
        // The other nutrients add up like fibre: what either side knows.
        expect(addNutrients({ ...noFibre, other: { sodium: 100, iron: 1.25 } }, { ...noFibre, other: { sodium: 50 } }).other)
            .toEqual({ sodium: 150, iron: 1.25 });
        expect(nutrientsFor({ ...noFibre, other: { b1_thiamine: 0.07 } }, 50).other).toEqual({ b1_thiamine: 0.04 });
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

    it("checks a new portion, saying why it can't be added (#137)", () => {
        const slice = { name: "Slice", grams: 30 };
        expect(newPortion(" witte pens ", "100", [slice])).toEqual({ portion: { name: "witte pens", grams: 100 } });
        expect(newPortion("piece", "12,5", [])).toEqual({ portion: { name: "piece", grams: 12.5 } });
        expect(newPortion("piece", "5000", [])).toEqual({ portion: { name: "piece", grams: 5000 } });
        const why = (name: string, grams: string, existing = [slice]) => (newPortion(name, grams, existing) as { error: string }).error;
        expect(why("  ", "100")).toMatch(/name/);
        expect(why("x".repeat(41), "100")).toMatch(/40 characters/);
        expect(why("slice", "100")).toMatch(/already has/);
        for (const grams of ["", "0", "0.04"]) expect(why("piece", grams)).toMatch(/weighs in grams/);
        expect(why("piece", "5000.1")).toMatch(/at most 5000 g/);
        expect(why("piece", "100", Array.from({ length: 10 }, (_, i) => ({ name: `p${i}`, grams: 1 })))).toMatch(/at most 10/);
    });

    it("turns servings into grams", () => {
        expect(gramsFor(2, { kind: "serving", serving: { name: "slice", grams: 30 } })).toBe(60);
        expect(gramsFor(150, { kind: "grams" })).toBe(150);
    });

    it("logs exactly what was typed in grams, with or without portions on the food (#277)", () => {
        expect(gramsFor(137, { kind: "grams" })).toBe(137);
        expect(gramsFor(137.5, { kind: "grams" })).toBe(137.5);
        expect(gramsFor(parseAmount("137")!, { kind: "grams" })).toBe(137);
    });

    it("describes the amount the way it was entered", () => {
        expect(describeAmount({ foodId: "f", grams: 60, servingName: "slice", servingCount: 2 })).toBe("2 slice (60 g)");
        expect(describeAmount({ foodId: "f", grams: 150, servingName: null, servingCount: null })).toBe("150 g");
        expect(describeAmount({ foodId: null, grams: null, servingName: null, servingCount: null })).toBe("Quick add");
        expect(describeAmount({ foodId: null, grams: 30, servingName: "serving", servingCount: 2, imported: true })).toBe("2 serving (30 g) · MacroFactor");
        expect(describeAmount({ foodId: null, grams: null, servingName: null, servingCount: null, imported: true })).toBe("MacroFactor");
    });

    it("fills a bar up to the target and no further", () => {
        expect(fill(1200, 2400)).toBe(0.5);
        expect(fill(3000, 2400)).toBe(1);
        expect(fill(500, null)).toBe(0);
    });

    it("formats kcal", () => {
        expect(formatKcal(1240.4)).toBe("1,240");
    });
});

describe("recipePer100G", () => {
    it("spreads the ingredients over the cooked weight, so 300 g of 1200 g is a quarter", () => {
        const per100G = recipePer100G([
            { per100G: { kcal: 350, proteinG: 12, carbsG: 70, fatG: 2 }, grams: 500 },
            { per100G: { kcal: 250, proteinG: 20, carbsG: 0, fatG: 18 }, grams: 400 },
            { per100G: { kcal: 20, proteinG: 1, carbsG: 4, fatG: 0 }, grams: 800 },
            { per100G: { kcal: 900, proteinG: 0, carbsG: 0, fatG: 100 }, grams: 10 },
        ], 1200);
        expect(nutrientsFor(per100G, 300).kcal).toBe(750);
    });

    it("uses the ingredients' weight without a cooked weight", () => {
        expect(recipePer100G([{ per100G: { kcal: 130, proteinG: 2.7, carbsG: 28, fatG: 0.3 }, grams: 600 }], 600).kcal).toBe(130);
    });

    it("suggests targets from calories with the macro calculator's split (#122)", () => {
        const s = suggestTargets({ kcal: 2584, weightKg: 80 });
        expect(s.kcal).toBe(2580);
        // No goal is maintain: the same macros the calculator gives.
        expect(pick(s)).toEqual(pick(macroTargets({ kcal: 2580, weightKg: 80, goal: "maintain" })));
        // The weekly goal's protein carries over.
        const lose = { goal: "Lose", ratePct: 0.5, proteinPerKg: 2.2, split: "Balanced" } as const;
        expect(suggestTargets({ kcal: 2200, weightKg: 80, goal: lose }).proteinG).toBe(175);
        expect(suggestTargets({ kcal: 2200, weightKg: 80, goal: { ...lose, goal: "Gain", proteinPerKg: 2 } }).proteinG).toBe(160);
        // Every calorie is accounted for, within rounding.
        const { proteinG, carbsG, fatG } = suggestTargets({ kcal: 2500, weightKg: 70 });
        expect(Math.abs(proteinG * 4 + carbsG * 4 + fatG * 9 - 2500)).toBeLessThanOrEqual(20);
    });

    it("suggests calories from the expenditure and the goal, like the weekly check-in", () => {
        const lose = { goal: "Lose", ratePct: 0.5, proteinPerKg: 2.2, split: "Balanced" } as const;
        // 80 kg × 0.5 % = 0.4 kg a week × 7,700 / 7 = 440 kcal a day under the expenditure.
        const s = suggestTargets({ kcal: 2580, weightKg: 80, goal: lose, bmrKcal: 1700, fromExpenditure: true });
        expect(s.kcal).toBe(2140);
        expect(s.deltaKcal).toBe(-440);
        expect(s.floored).toBe(false);
        // Never under resting energy × 1.1.
        const floored = suggestTargets({ kcal: 2000, weightKg: 80, goal: { ...lose, ratePct: 1 }, bmrKcal: 1700, fromExpenditure: true });
        expect(floored.kcal).toBe(1870);
        expect(floored.floored).toBe(true);
        // Typed calories aren't moved; the split sets the fat.
        expect(suggestTargets({ kcal: 2000, weightKg: 80, goal: { ...lose, split: "LowCarb" } }).fatG).toBe(90);
    });
});

function pick(m: { proteinG: number; carbsG: number; fatG: number }) {
    return { proteinG: m.proteinG, carbsG: m.carbsG, fatG: m.fatG };
}

describe("calmCaps", () => {
    it("puts shouted database names in normal case and leaves the rest", () => {
        expect(calmCaps("CHICK-FIL-A, hash browns")).toBe("Chick-Fil-A, hash browns");
        expect(calmCaps("APPLEBEE'S, chili")).toBe("Applebee's, chili");
        expect(calmCaps("SMART SOUP, Moroccan Chick Pea")).toBe("Smart Soup, Moroccan Chick Pea");
        expect(calmCaps("Chicken, ground, raw")).toBe("Chicken, ground, raw");
        expect(calmCaps("BBQ sauce, USDA")).toBe("BBQ sauce, USDA");
    });
});

describe("servingLabel", () => {
    it("keeps one piece as named, with its estimate mark", () => {
        expect(servingLabel("1 wrap", 1)).toBe("1 wrap");
        expect(servingLabel("≈ 1 wrap", 1)).toBe("≈ 1 wrap");
    });

    it("counts pieces instead of repeating the 1", () => {
        expect(servingLabel("≈ 1 cherry tomato", 6)).toBe("≈ 6 × cherry tomato");
        expect(servingLabel("1 slice", 3)).toBe("3 × slice");
    });

    it("puts any other name after the count, as before", () => {
        expect(servingLabel("serving", 2)).toBe("2 serving");
        expect(servingLabel("medium", 1.5)).toBe("1.5 medium");
    });

    it("shows the grams next to it in an amount", () => {
        expect(describeAmount({ foodId: "x", grams: 90, servingName: "≈ 1 cherry tomato", servingCount: 6 })).toBe("≈ 6 × cherry tomato (90 g)");
    });
});

describe("defaultServing", () => {
    it("opens on a piece before a measure", () => {
        const cup = { name: "1 cup", grams: 149 };
        const tomato = { name: "≈ 1 cherry tomato", grams: 15 };
        expect(defaultServing([cup, tomato])).toBe(tomato);
    });

    it("keeps the first one when every portion is a measure or there is only one", () => {
        const cup = { name: "1 cup", grams: 240 };
        const mug = { name: "≈ 1 mug", grams: 300 };
        expect(defaultServing([cup, mug])).toBe(cup);
        expect(defaultServing([])).toBeUndefined();
    });

    it("doesn't take 'can' out of another word", () => {
        const scan = { name: "1 scandinavian slice", grams: 30 };
        expect(defaultServing([scan])).toBe(scan);
    });
});
