import { describe, expect, it } from "vitest";
import { assistanceProblem, bodyweightLabel, bodyWeightOn, totalKg, withLoads } from "./bodyweight.ts";

const set = (weight: number | null, loadKg?: number) => ({ type: "Strength", weight, weightUnit: "kg", loadKg });

describe("bodyweight exercises", () => {
    it("shows what was added or assisted", () => {
        expect(bodyweightLabel(10, "Kg")).toBe("BW + 10 kg");
        expect(bodyweightLabel(-20, "kg")).toBe("BW − 20 kg");
        expect(bodyweightLabel(0, "kg")).toBe("BW");
    });

    it("works the total load out of body weight, share and what was logged", () => {
        const loads = (weight: number, share: number | null) =>
            totalKg(withLoads([{ exerciseId: "x", sets: [set(weight)] }], { x: { bodyweightShare: share } }, 80)[0].sets[0]);
        expect(loads(10, 1)).toBe(90);
        expect(loads(-20, 1)).toBe(60);
        expect(loads(0, 0.64)).toBeCloseTo(51.2);
        expect(loads(50, null)).toBe(50);
    });

    it("prefers the total the server sent", () => expect(totalKg(set(10, 85))).toBe(85));

    it("takes the last weigh-in up to the day, else the first after, else the profile's", () => {
        const log = [{ date: "2026-03-12", weightKg: 82 }, { date: "2026-03-02", weightKg: 80 }];
        expect(bodyWeightOn(log, "2026-03-11", 70)).toBe(80);
        expect(bodyWeightOn(log, "2026-03-12", 70)).toBe(82);
        expect(bodyWeightOn(log, "2026-01-01", 70)).toBe(80);
        expect(bodyWeightOn([], "2026-01-01", 70)).toBe(70);
    });

    it("says why assistance leaves nothing to lift", () => {
        expect(assistanceProblem(set(-80), 1, 80)).toMatch(/leaves nothing to lift/);
        expect(assistanceProblem(set(-79), 1, 80)).toBeNull();
    });
});
