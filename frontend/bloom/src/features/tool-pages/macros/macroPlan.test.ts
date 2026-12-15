import { describe, expect, it } from "vitest";
import { arrivalDate, formatArrival, macroPlan, targetProblem, weeksToTarget, type MacroInputs } from "./macroPlan.ts";

const base: MacroInputs = {
    weightKg: 80, heightCm: 180, age: 30, sex: "male", bodyFatPct: null,
    activity: "moderate", goal: "maintain", ratePct: 0, proteinPerKg: 1.6,
};

describe("macroPlan", () => {
    it("uses Mifflin-St Jeor without a body fat reading", () => {
        const p = macroPlan(base)!;
        expect(p.formula).toBe("mifflin");
        expect(p.bmr).toBeCloseTo(1780, 6); // 800 + 1125 − 150 + 5
        expect(p.maintenance).toBe(2760); // 1780 × 1.55 = 2759
        expect(p.kcal).toBe(2760);
        expect(p.kgPerWeek).toBe(0);
    });

    it("uses Katch-McArdle with a body fat reading, and then doesn't need sex", () => {
        const p = macroPlan({ ...base, sex: null, bodyFatPct: 15 })!;
        expect(p.formula).toBe("katch");
        expect(p.bmr).toBeCloseTo(370 + 21.6 * 68, 6);
    });

    it("starts from the measured expenditure when there is one, like the weekly check-in", () => {
        const p = macroPlan({ ...base, measuredKcal: 2300, goal: "lose", ratePct: 0.5 })!;
        expect(p.maintenance).toBe(2300);
        expect(p.kcal).toBe(1960); // 2300 − 440, above the floor of 1.1 × 1780 = 1958
        expect(macroPlan({ ...base, measuredKcal: 1800 })!.kcal).toBe(1960); // the floor wins
    });

    it("needs sex when there's no body fat reading", () => {
        expect(macroPlan({ ...base, sex: null })).toBeNull();
    });

    it("is null for missing measurements", () => {
        expect(macroPlan({ ...base, weightKg: 0 })).toBeNull();
        expect(macroPlan({ ...base, heightCm: 0 })).toBeNull();
        expect(macroPlan({ ...base, age: 0 })).toBeNull();
    });

    it("subtracts for losing and adds for gaining, by % of body weight per week", () => {
        const lose = macroPlan({ ...base, goal: "lose", ratePct: 0.5, proteinPerKg: 2.2 })!;
        expect(lose.kgPerWeek).toBeCloseTo(-0.4, 9);
        expect(lose.kcal).toBe(2320); // 2759 − 440, rounded
        const gain = macroPlan({ ...base, goal: "gain", ratePct: 0.25 })!;
        expect(gain.kcal).toBe(2980); // 2759 + 220
    });

    it("macros add back up to the target", () => {
        for (const goal of ["lose", "maintain", "gain"] as const) {
            const p = macroPlan({ ...base, goal, ratePct: goal === "maintain" ? 0 : 0.5 })!;
            const { proteinG, fatG, carbsG } = p.macros;
            expect(Math.abs(proteinG * 4 + fatG * 9 + carbsG * 4 - p.kcal)).toBeLessThanOrEqual(10);
        }
    });

    it("caps a steep deficit at the floor", () => {
        const p = macroPlan({ ...base, activity: "sedentary", goal: "lose", ratePct: 1 })!;
        expect(p.capped).toBe(true);
        expect(p.kcal).toBe(1960); // 1780 × 1.1
    });
});

describe("target weight (#193)", () => {
    it("takes the gap over the weekly change, and is 0 once there", () => {
        expect(weeksToTarget(80, -0.4, 75)).toBeCloseTo(12.5, 9);
        expect(weeksToTarget(70, 0.175, 73.5)).toBeCloseTo(20, 9);
        expect(weeksToTarget(75.02, -0.4, 75)).toBe(0);
    });

    it("is null when the rate is 0 or the target lies the other way", () => {
        expect(weeksToTarget(80, 0, 75)).toBeNull();
        expect(weeksToTarget(80, 0.2, 75)).toBeNull();
        expect(weeksToTarget(80, -0.4, 85)).toBeNull();
    });

    it("rounds the arrival up to a whole day, across months and years", () => {
        // 12.5 weeks = 87.5 days → 88 days after 12 Dec 2026.
        const d = arrivalDate(new Date(2026, 11, 12, 15, 30), 12.5);
        expect([d.getFullYear(), d.getMonth(), d.getDate()]).toEqual([2027, 2, 10]);
        expect(formatArrival(d, new Date(2026, 11, 12))).toBe("10 Mar 2027");
        expect(formatArrival(d, new Date(2027, 0, 1))).toBe("10 Mar");
    });

    it("refuses a target out of range or on the wrong side", () => {
        expect(targetProblem("lose", 80, 29)).not.toBeNull();
        expect(targetProblem("lose", 80, 81)).not.toBeNull();
        expect(targetProblem("gain", 80, 79)).not.toBeNull();
        expect(targetProblem("lose", 80, 75)).toBeNull();
        expect(targetProblem("gain", null, 85)).toBeNull();
    });
});
