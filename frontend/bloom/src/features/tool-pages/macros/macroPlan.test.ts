import { describe, expect, it } from "vitest";
import { arrivalDate, dayKinds, fewestDays, formatArrival, macroPlan, rateForDays, targetProblem, weeksToTarget, type MacroInputs } from "./macroPlan.ts";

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

describe("a date to be there by", () => {
    it("works out the rate it takes", () => {
        expect(rateForDays(80, 76, 70)).toBeCloseTo(0.5, 6); // 4 kg in 10 weeks: 0.4 kg, 0.5 % of 80
        expect(rateForDays(80, 84, 140)).toBeCloseTo(0.25, 6);
        expect(rateForDays(80, 76, 0)).toBeNull();
    });

    it("arrives on the day you picked", () => {
        for (const days of [20, 90, 133]) {
            const rate = rateForDays(80.3, 77, days)!, weeks = weeksToTarget(80.3, -(80.3 * rate) / 100, 77)!;
            expect(arrivalDate(new Date(2027, 0, 1), weeks)).toEqual(new Date(2027, 0, 1 + days));
        }
    });

    it("knows the soonest the fastest rate gets there", () => {
        expect(fewestDays("lose", 80, 76)).toBe(35); // at most 1 % a week: 0.8 kg
        expect(fewestDays("lose", 80.3, 77)).toBe(29);
    });
});

// The same numbers as TrainingDayTargetsTests, so this page and the server agree.
describe("training and rest days", () => {
    it("eats more on training days and less on rest days, the same over the week", () => {
        expect(dayKinds(2500, 300, 10, 4)).toEqual({ training: { kcal: 2750, carbsG: 363 }, rest: { kcal: 2167, carbsG: 217 } });
    });

    it.each([5.5, 6.75])("keeps three quarters on a rest day when you train %s days", days => {
        const { training, rest } = dayKinds(2400, 300, 20, days)!;
        expect(rest.kcal).toBe(1800);
        expect((training.kcal * days + rest.kcal * (7 - days)) / 7).toBeCloseTo(2400, 0);
    });

    it("never takes carbs under zero", () => expect(dayKinds(2500, 20, 10, 4)!.rest.carbsG).toBe(0));

    it("is off without a shift, or without both kinds of days", () => {
        expect([dayKinds(2500, 300, 0, 4), dayKinds(2500, 300, 10, 0), dayKinds(2500, 300, 10, 7)]).toEqual([null, null, null]);
    });
});
