import { describe, it, expect } from "vitest";
import { describeGroup, groupSets } from "./groupSets.ts";
import type { LoggedSet } from "./api.ts";

const strength = (order: number, reps: number, weight: number | null, extra: Partial<LoggedSet> = {}): LoggedSet =>
    ({ type: "Strength", order, reps, weight, weightUnit: "Kg", rir: null, duration: null, distance: null, distanceUnit: null, ...extra });
const text = (sets: LoggedSet[], bodyweight = false) => groupSets(sets).map(g => { const d = describeGroup(g, bodyweight); return `${d.main} ${d.side}`; });

describe("groupSets", () => {
    it("joins equal sets in a row", () => {
        const groups = groupSets([strength(1, 8, 60), strength(2, 8, 60), strength(3, 8, 60)]);
        expect(groups).toHaveLength(1);
        expect(groups[0].count).toBe(3);
        expect(text([strength(1, 8, 60), strength(2, 8, 60), strength(3, 8, 60)])).toEqual(["3 × 8 · 60 kg"]);
    });

    it("keeps different sets apart, with no '1 ×'", () => {
        expect(text([strength(1, 6, 60), strength(2, 5, 65), strength(3, 5, 65)])).toEqual(["6 × 60 kg", "2 × 5 · 65 kg"]);
    });

    it("only joins sets that are next to each other", () => {
        expect(groupSets([strength(1, 8, 60), strength(2, 6, 70), strength(3, 8, 60)]).map(g => g.count)).toEqual([1, 1, 1]);
    });

    it("ignores RIR", () => {
        expect(text([strength(1, 8, 60, { rir: 2 }), strength(2, 8, 60, { rir: 1 })])).toEqual(["2 × 8 · 60 kg"]);
    });

    it("keeps a warm-up marker apart from working sets", () => {
        expect(groupSets([strength(1, 8, 40, { marker: "WarmUp" }), strength(2, 8, 40)])).toHaveLength(2);
    });

    it("reads sets without a load as reps", () => {
        expect(text([strength(1, 12, null), strength(2, 12, null)])).toEqual(["2 × 12 reps"]);
        expect(text([strength(1, 12, null)])).toEqual(["12 reps"]);
    });

    it("reads bodyweight sets with their extra load", () => {
        expect(text([strength(1, 8, 10), strength(2, 8, 10)], true)).toEqual(["2 × 8 · BW + 10 kg"]);
    });

    it("groups cardio by distance and time", () => {
        const run = (order: number, duration: string): LoggedSet => ({ type: "Cardio", order, reps: null, weight: null, weightUnit: null, rir: null, duration, distance: 1, distanceUnit: "km" });
        expect(text([run(1, "00:05:00"), run(2, "00:05:00"), run(3, "00:06:00")])).toEqual(["2 × 1 km 5m 0s", "1 km 6m 0s"]);
    });
});
