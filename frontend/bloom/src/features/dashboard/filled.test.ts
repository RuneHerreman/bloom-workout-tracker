import { describe, expect, it } from "vitest";
import { filledCards, NOTHING_YET } from "./filled.ts";

const shown = (facts: Partial<typeof NOTHING_YET>) =>
    Object.entries(filledCards({ ...NOTHING_YET, ...facts })).filter(([, on]) => on).map(([card]) => card).sort();

describe("filledCards", () => {
    it("shows no card on an account with nothing in it", () => expect(shown({})).toEqual([]));

    it("shows every card once there's data for all of them", () => {
        const all = Object.fromEntries(Object.keys(NOTHING_YET).map(k => [k, true]));
        const off = Object.entries(filledCards({ ...NOTHING_YET, ...all })).filter(([, on]) => !on);
        expect(off).toEqual([]);
    });

    it("shows the training cards after a run, without the lifting ones", () => {
        expect(shown({ trained: true })).toContain("Workouts");
        expect(shown({ trained: true })).not.toContain("Volume");
        expect(shown({ trained: true, lifted: true })).toContain("Volume");
    });

    it("shows only the weight cards after a first weigh-in", () => expect(shown({ weighed: true })).toEqual(["WeighIns", "WeightTrend"]));

    it("shows what's left to eat as soon as there are targets", () => {
        expect(shown({ targets: true })).toEqual(["Calories", "Carbs", "Fat", "Protein"]);
    });

    it("keeps an expenditure from the formula away until something was logged", () => {
        expect(shown({ expenditure: true })).toEqual([]);
        expect(shown({ expenditure: true, weighed: true })).toContain("Expenditure");
    });
});
