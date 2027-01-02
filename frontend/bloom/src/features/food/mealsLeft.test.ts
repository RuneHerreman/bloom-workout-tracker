import { describe, expect, it } from "vitest";
import { mealsLeftText } from "./mealsLeft.ts";
import type { MealLeftData, NextMealData } from "./types.ts";

const meal = (hour: number, kcal: number, snack = false, share = 0.4): MealLeftData =>
    ({ time: new Date(2026, 11, 10, hour, 0).toISOString(), share, snack, kcal, proteinG: 50, carbsG: 90, fatG: 25 });
const plan = (meals: MealLeftData[]): NextMealData => ({ left: { kcal: 1340, proteinG: 90, carbsG: 150, fatG: 40 }, meals, isDefault: false });

describe("mealsLeftText", () => {
    it("names how many meals are left and what the next can hold", () => {
        const t = mealsLeftText(plan([meal(19, 850), meal(21, 300)]));
        expect(t).toEqual({ headline: "2 meals left", detail: "next around 19:00: ~850 kcal, 50 g protein", hour: 19 });
    });
    it("says one meal in the singular", () => {
        expect(mealsLeftText(plan([meal(19, 1200)])).headline).toBe("1 meal left");
    });
    it("calls what's left after every usual meal a snack", () => {
        expect(mealsLeftText(plan([meal(20, 300, true, 0)]))).toMatchObject({ headline: "A snack left", detail: "~300 kcal, 50 g protein" });
    });
    it("says how much is left when it's too much for a snack", () => {
        expect(mealsLeftText(plan([meal(20, 2450, false, 0)]))).toEqual({ headline: "2,450 kcal left", detail: "50 g protein", hour: 20 });
    });
    it("says nothing is left when over target, with nowhere to add at", () => {
        expect(mealsLeftText(plan([]))).toMatchObject({ headline: "Nothing left today", hour: null });
    });
});
