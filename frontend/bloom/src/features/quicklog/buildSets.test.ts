import { describe, expect, it } from "vitest";
import { parseQuickLog } from "./parse.ts";
import { buildSets, describeSet, summarizeSets } from "./buildSets.ts";

describe("buildSets", () => {
    it("turns 'bench 3x8 80' into 3 strength sets of 8 x 80 kg", () => {
        const { sets, problem } = buildSets(parseQuickLog("bench 3x8 80").sets, "Strength");
        expect(problem).toBeNull();
        expect(sets).toHaveLength(3);
        expect(sets.map(s => s.order)).toEqual([1, 2, 3]);
        expect(sets[0]).toMatchObject({ type: "Strength", reps: 8, weight: 80, weightUnit: "kg", distance: null, duration: null, marker: null });
        expect(summarizeSets(sets)).toEqual(["3 sets: 8 reps × 80 kg"]);
    });

    it("takes added and assisted weight on a bodyweight exercise only", () => {
        const build = (text: string, bodyweight: boolean) => buildSets(parseQuickLog(text).sets, "Strength", undefined, bodyweight);
        expect(summarizeSets(build("pull up 3x8 +10", true).sets, true)).toEqual(["3 sets: 8 reps × BW + 10 kg"]);
        expect(build("pull up 3x8 -20", true).sets[0].weight).toBe(-20);
        expect(build("bench 3x8 -20", false).problem).toMatch(/below 0/);
    });

    it("uses the unit from the text, else the default (last time's)", () => {
        expect(buildSets(parseQuickLog("bench 3x8 175lb").sets, "Strength").sets[0].weightUnit).toBe("lbs");
        expect(buildSets(parseQuickLog("bench 3x8 175").sets, "Strength", { weightUnit: "lbs", distanceUnit: "km" }).sets[0].weightUnit).toBe("lbs");
    });

    it("builds a cardio set with distance and an hh:mm:ss duration", () => {
        const { sets } = buildSets(parseQuickLog("run 5k 25:30").sets, "Cardio");
        expect(sets).toHaveLength(1);
        expect(sets[0]).toMatchObject({ type: "Cardio", distance: 5, distanceUnit: "km", duration: "00:25:30", reps: null, weight: null });
        expect(summarizeSets(sets)).toEqual(["5 km in 25m 30s"]);
    });

    it("keeps miles and the cardio default unit", () => {
        expect(buildSets(parseQuickLog("run 3mi").sets, "Cardio").sets[0].distanceUnit).toBe("miles");
        expect(buildSets(parseQuickLog("run 3").sets, "Cardio").problem).not.toBeNull();
    });

    it("lets a strength exercise hold a duration (plank)", () => {
        const { sets, problem } = buildSets(parseQuickLog("plank 3x60s").sets, "Strength");
        expect(problem).toBeNull();
        expect(sets.map(s => s.duration)).toEqual(["00:01:00", "00:01:00", "00:01:00"]);
    });

    it("refuses reps for cardio and distance for strength", () => {
        expect(buildSets(parseQuickLog("run 3x8 80").sets, "Cardio").problem).toMatch(/cardio/);
        expect(buildSets(parseQuickLog("bench 5k").sets, "Strength").problem).toMatch(/no distance/);
    });

    it("gives no sets for a bare exercise name", () => {
        expect(buildSets(parseQuickLog("bench").sets, "Strength")).toEqual({ sets: [], problem: null });
    });

    it("describes sets compactly", () => {
        const [s] = buildSets(parseQuickLog("deadlift 5/5/3 @140 rir2").sets, "Strength").sets;
        expect(describeSet(s)).toBe("5 reps × 140 kg RIR 2");
    });

    it("collapses only identical neighbours", () => {
        const { sets } = buildSets(parseQuickLog("squat 100x5, 105x5, 105x5").sets, "Strength");
        expect(summarizeSets(sets)).toEqual(["5 reps × 100 kg", "2 sets: 5 reps × 105 kg"]);
    });
});
