import { describe, expect, it } from "vitest";
import { barExercises } from "./recentPicks.ts";

const items = ["ride", "bench", "squat", "row", "curl", "press", "dip"].map(id => ({ id }));
const ids = (recent: string[], selected: string | null = null) => barExercises(items, recent, selected).map(i => i.id);

describe("the exercise bar", () => {
    it("holds the five done most before anything was looked up", () => {
        expect(ids([])).toEqual(["ride", "bench", "squat", "row", "curl"]);
    });

    it("starts with what was looked up last", () => {
        expect(ids(["dip", "squat"])).toEqual(["dip", "squat", "ride", "bench", "row"]);
    });

    it("leaves out a looked-up exercise that is gone", () => {
        expect(ids(["deleted", "dip"])).toEqual(["dip", "ride", "bench", "squat", "row"]);
    });

    it("keeps the one on screen in it, without moving the others", () => {
        expect(ids([], "bench")).toEqual(["ride", "bench", "squat", "row", "curl"]);
        expect(ids([], "dip")).toEqual(["ride", "bench", "squat", "row", "dip"]);
    });
});
