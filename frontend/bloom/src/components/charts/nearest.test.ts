import { describe, expect, it } from "vitest";
import { nearestWithData, stepWithData } from "./nearest.ts";

const p = (v: number | null, w: number | null = null) => ({ values: { a: v, b: w } });
const xOf = (i: number) => i * 10;

describe("nearestWithData", () => {
    const points = [p(1), p(null), p(null), p(null), p(5)];

    it("picks the point under the cursor when it has data", () => {
        expect(nearestWithData(points, xOf, 1, ["a"])).toBe(0);
        expect(nearestWithData(points, xOf, 39, ["a"])).toBe(4);
    });
    it("skips empty points and lands on the nearest one with data", () => {
        expect(nearestWithData(points, xOf, 10, ["a"])).toBe(0);
        expect(nearestWithData(points, xOf, 30, ["a"])).toBe(4);
    });
    it("breaks a tie towards the earlier point", () => {
        expect(nearestWithData(points, xOf, 20, ["a"])).toBe(0);
    });
    it("counts a point as having data when any shown series has a value", () => {
        expect(nearestWithData([p(null, 2), p(null), p(3)], xOf, 10, ["a", "b"])).toBe(0);
        expect(nearestWithData([p(null, 2), p(null), p(3)], xOf, 10, ["a"])).toBe(2);
    });
    it("treats zero as data", () => {
        expect(nearestWithData([p(0), p(null)], xOf, 10, ["a"])).toBe(0);
    });
    it("returns null when nothing has data", () => {
        expect(nearestWithData([p(null), p(null)], xOf, 0, ["a"])).toBeNull();
        expect(nearestWithData([], xOf, 0, ["a"])).toBeNull();
    });
});

describe("stepWithData", () => {
    const points = [p(1), p(null), p(null), p(4), p(null)];

    it("jumps over empty points", () => {
        expect(stepWithData(points, 0, 1, ["a"])).toBe(3);
        expect(stepWithData(points, 3, -1, ["a"])).toBe(0);
    });
    it("starts at the matching end when nothing is selected", () => {
        expect(stepWithData(points, null, 1, ["a"])).toBe(0);
        expect(stepWithData(points, null, -1, ["a"])).toBe(3);
    });
    it("stays put at the end of the data", () => {
        expect(stepWithData(points, 3, 1, ["a"])).toBe(3);
        expect(stepWithData(points, 0, -1, ["a"])).toBe(0);
    });
    it("returns null when nothing has data", () => {
        expect(stepWithData([p(null)], null, 1, ["a"])).toBeNull();
    });
});
