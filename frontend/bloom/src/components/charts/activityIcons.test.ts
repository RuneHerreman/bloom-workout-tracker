import { describe, expect, it } from "vitest";
import { placeIcons } from "./activityIcons.ts";

describe("icons over a chart's timeline", () => {
    it("sit over the middle of their line", () => {
        expect(placeIcons([{ left: 0, width: 40 }, { left: 100, width: 4 }])).toEqual([20, 102]);
    });
    it("move along their line when two overlap", () => {
        expect(placeIcons([{ left: 0, width: 60 }, { left: 0, width: 60 }])).toEqual([30, 50]);
    });
    it("are left out when a short line has no room beside the one before", () => {
        expect(placeIcons([{ left: 60, width: 4 }, { left: 50, width: 4 }, { left: 90, width: 4 }])).toEqual([null, 52, 92]);
    });
});
