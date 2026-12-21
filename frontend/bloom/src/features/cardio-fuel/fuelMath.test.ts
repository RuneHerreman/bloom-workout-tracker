import { describe, expect, it } from "vitest";
import { carbRate, rehearsalRate, fuelBlock, plannedUnits, raceMeals, sugarPlan, suggestedLimit, triathlonBlocks, type Intake } from "./fuelMath.ts";

describe("cardio fuel maths", () => {
    it("picks the rate by duration, capped by the gut limit", () => {
        expect([45, 60, 75, 150, 151].map(m => carbRate(m, 60))).toEqual([0, 30, 60, 60, 60]);
        expect(carbRate(151, 90)).toBe(90);
        expect(carbRate(120, 40)).toBe(40);
    });

    it("schedules whole gels from 20 minutes, none in the last 10", () => {
        expect(fuelBlock(120, 60, 25)).toEqual({ gramsPerHour: 60, takeAt: [20, 43, 65, 88, 110], grams: 125 });
        expect(fuelBlock(45, 0).takeAt).toEqual([]);
    });

    it("gives the triathlon run two thirds of the bike rate", () => {
        const { bike, run } = triathlonBlocks(30, 80, 50, 90);
        expect([bike.gramsPerHour, run.gramsPerHour]).toEqual([90, 60]);
    });

    it("loads carbs only before long races", () => {
        expect(raceMeals(120, 70)).toEqual({ dayBeforeCarbs: 560, breakfastCarbs: 140, afterCarbs: 70, afterProtein: 21 });
        expect(raceMeals(90, 70).dayBeforeCarbs).toBeNull();
    });

    it("suggests a new limit from the last sessions", () => {
        const at = (day: number, grams: number, stomach: Intake["stomach"]): Intake => ({ at: `2026-12-0${day}T10:00:00Z`, minutes: 120, grams, stomach });
        expect(suggestedLimit(60, null, [at(1, 120, "Fine"), at(2, 130, "Fine")])).toBe(70);
        expect(suggestedLimit(60, null, [at(1, 120, "Fine"), at(2, 80, "Fine")])).toBeNull();
        expect(suggestedLimit(60, null, [at(1, 120, "Fine"), at(2, 120, "Bad")])).toBe(50);
        expect(suggestedLimit(30, null, [at(1, 60, "Bad")])).toBeNull();
        expect(suggestedLimit(60, "2026-12-05T00:00:00Z", [at(1, 120, "Bad")])).toBeNull();
    });
});

describe("sugarPlan", () => {
    it("splits 105 g over three 500 ml bottles at a limit of 60", () => {
        const p = sugarPlan(105, 60, 500)!;
        expect(p).toMatchObject({ totalGrams: 105, bottles: 3, gramsPerBottle: 35 });
        expect(p.bottleStarts).toEqual([0, 35, 70]);
    });
    it("needs two 750 ml bottles of 55 g", () => {
        expect(sugarPlan(105, 60, 750)).toMatchObject({ bottles: 2, gramsPerBottle: 55 });
    });
    it("allows 75 g in a 500 ml bottle at a limit of 90", () => {
        expect(sugarPlan(150, 90, 500)).toMatchObject({ totalGrams: 150, bottles: 2, gramsPerBottle: 75 });
    });
    it("sips every 15 minutes, none in the last 10, and nothing under an hour", () => {
        expect(sugarPlan(65, 60, 500)!.sipAt).toEqual([15, 30, 45]);
        expect(sugarPlan(40, 60, 500)).toBeNull();
    });

    it("a fuel rehearsal for a race at 70 g/h plans 70 g/h, however short the session", () => {
        const race = { minutes: 180 };

        expect(rehearsalRate(race, 70)).toBe(70);
        expect(sugarPlan(105, 70, 500, rehearsalRate(race, 70))!.gramsPerHour).toBe(70);
        expect(sugarPlan(105, 70, 500)!.gramsPerHour).toBe(60);
        expect(fuelBlock(105, rehearsalRate(race, 70)).gramsPerHour).toBe(70);
    });
});

describe("plannedUnits", () => {
    it("lists the bottles of the plan, each with its grams", () => {
        expect(plannedUnits(105, 60, 500, 25).map(u => u.grams)).toEqual([35, 35, 35]);
    });
    it("lists gels when there is no bottle, and nothing under an hour", () => {
        expect(plannedUnits(90, 60, null, 25).every(u => u.grams === 25)).toBe(true);
        expect(plannedUnits(40, 60, 500, 25)).toEqual([]);
    });
});
