import { describe, expect, it } from "vitest";
import { carbRate, fuelBlock, raceMeals, suggestedLimit, triathlonBlocks, type Intake } from "./fuelMath.ts";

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
