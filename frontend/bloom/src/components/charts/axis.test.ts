import { describe, expect, it } from "vitest";
import { clockLabel, clockScale, compactNumber, niceScale } from "./axis.ts";

describe("niceScale", () => {
    it("counts in 1, 2 or 5 and stays close to the data", () => {
        expect(niceScale(81.2, 84.9)).toEqual({ lo: 81.2, hi: 84.9, ticks: [82, 83, 84] });
        expect(niceScale(0, 8.4).ticks).toEqual([0, 2, 4, 6, 8]);
        expect(niceScale(57, 83).ticks).toEqual([60, 65, 70, 75, 80]);
        expect(niceScale(-420, 610).ticks).toEqual([-400, -200, 0, 200, 400, 600]);
    });
    it("never gives more than six ticks", () => {
        for (let hi = 1; hi < 3000; hi += 7) expect(niceScale(0, hi).ticks.length).toBeLessThanOrEqual(6);
    });
});

describe("clockScale", () => {
    it("steps in seconds people read", () => {
        expect(clockScale(22.4, 23.6).ticks.map(clockLabel)).toEqual(["22:30", "22:45", "23:00", "23:15", "23:30"]);
        expect(clockLabel(65)).toBe("1:05:00");
    });
});

describe("compactNumber", () => {
    it("keeps ticks half a step apart readable", () => {
        expect([81.5, 82, 82.5].map(v => compactNumber(v, 0.5))).toEqual(["81.5", "82", "82.5"]);
        expect(compactNumber(80, 20)).toBe("80");
        expect(compactNumber(12_000, 2000)).toBe("12K");
    });
});
