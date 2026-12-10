import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
    ZONE_COLOURS, boundsProblem, calculateBounds, formatRange, percentages, zoneColour, zoneColourVar, zoneOf, zoneRanges,
} from "./zones.ts";

const none = { maxHr: null, restingHr: null, lthr: null };

describe("calculateBounds (same numbers as HeartRateZonesTests.cs)", () => {
    it("max HR 190 gives the percent-of-max bounds", () => {
        expect(calculateBounds("MaxHr", { ...none, maxHr: 190 })).toEqual([114, 133, 152, 171]);
    });
    it("heart-rate reserve adds the percentages of the reserve to resting HR", () => {
        expect(calculateBounds("HeartRateReserve", { ...none, maxHr: 190, restingHr: 50 })).toEqual([134, 148, 162, 176]);
        // Automatic: reserve when resting is known, % of max otherwise.
        expect(calculateBounds("Automatic", { ...none, maxHr: 190, restingHr: 50 })).toEqual([134, 148, 162, 176]);
        expect(calculateBounds("Automatic", { ...none, maxHr: 190 })).toEqual([114, 133, 152, 171]);
    });
    it("LTHR uses percentages of the threshold", () => {
        expect(calculateBounds("Lthr", { ...none, lthr: 170 })).toEqual([145, 153, 162, 170]);
    });
    it("waits for the figures its method needs", () => {
        expect(calculateBounds("MaxHr", none)).toBeNull();
        expect(calculateBounds("HeartRateReserve", { ...none, maxHr: 190 })).toBeNull();
        expect(calculateBounds("HeartRateReserve", { ...none, maxHr: 190, restingHr: 190 })).toBeNull();
        expect(calculateBounds("Lthr", { ...none, maxHr: 190 })).toBeNull();
        expect(calculateBounds("MaxHr", { ...none, maxHr: 400 })).toBeNull();
    });
});

describe("zones", () => {
    const bounds = [114, 133, 152, 171];
    it("puts a heart rate in the first zone whose upper bound it does not pass", () => {
        expect([60, 114, 114.5, 152, 171, 172, 210].map(hr => zoneOf(bounds, hr))).toEqual([0, 0, 1, 2, 3, 4, 4]);
    });
    it("describes the ranges", () => {
        expect(zoneRanges(bounds).map(formatRange)).toEqual(["≤ 114", "115–133", "134–152", "153–171", "≥ 172"]);
    });
    it("rejects bounds that don't rise", () => {
        expect(boundsProblem(bounds)).toBeNull();
        expect(boundsProblem([110, 130, 130, 170])).toMatch(/above the previous/);
        expect(boundsProblem([10, 130, 150, 170])).toMatch(/between/);
        expect(boundsProblem([110, 130, 150])).not.toBeNull();
        expect(boundsProblem([110, 130.5, 150, 170])).not.toBeNull();
    });
});

describe("percentages", () => {
    it("adds up to exactly 100", () => {
        expect(percentages([1, 1, 1]).reduce((a, b) => a + b, 0)).toBe(100);
        expect(percentages([33.3, 33.3, 33.4, 0, 0])).toEqual([33, 33, 34, 0, 0]);
        expect(percentages([10, 20, 30, 40, 0])).toEqual([10, 20, 30, 40, 0]);
    });
    it("is all zero without time", () => {
        expect(percentages([0, 0, 0, 0, 0])).toEqual([0, 0, 0, 0, 0]);
    });
});

describe("zone colours", () => {
    it("are the same hexes as the --zone tokens in shared.css", () => {
        const css = readFileSync(new URL("../../assets/css/shared.css", import.meta.url), "utf8");
        const at = css.search(/^\.dark\s*\{/m);
        const [light, dark] = [css.slice(0, at), css.slice(at)];
        ZONE_COLOURS.light.forEach((c, i) => expect(light.toLowerCase()).toContain(`--zone-${i + 1}: ${c.toLowerCase()};`));
        ZONE_COLOURS.dark.forEach((c, i) => expect(dark.toLowerCase()).toContain(`--zone-${i + 1}: ${c.toLowerCase()};`));
    });
    it("are looked up by zone and theme", () => {
        expect(zoneColour(0, false)).toBe(ZONE_COLOURS.light[0]);
        expect(zoneColour(4, true)).toBe(ZONE_COLOURS.dark[4]);
        expect(zoneColour(9, false)).toBe(ZONE_COLOURS.light[4]);
        expect(zoneColourVar(2)).toBe("var(--zone-3)");
    });
});
