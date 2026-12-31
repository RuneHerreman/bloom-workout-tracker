import { describe, expect, it } from "vitest";
import { aheadOf, levelOf } from "./level.ts";

describe("levelOf", () => {
    const lift = { cuts: [60, 100, 125, 155] } as const;
    it.each([[59.5, 0], [60, 1], [99, 1], [100, 2], [125, 3], [154, 3], [155, 4], [300, 4]])("%d kg is level %d", (kg, level) => {
        expect(levelOf(kg, lift)).toBe(level);
    });

    it("counts less as better for a time", () => {
        const run = { cuts: [1923, 1538, 1282, 1099], lowerIsBetter: true } as const;
        expect([2000, 1923, 1585, 1538, 1282, 1099, 900].map(s => levelOf(s, run))).toEqual([0, 1, 1, 2, 3, 4, 4]);
    });
});

describe("aheadOf", () => {
    const deciles = [100, 110, 120, 130, 140, 150, 160, 170, 180];
    it.each([[100, 10], [105, 15], [140, 50], [179, 89], [180, 90], [250, 90]])("%d is ahead of %d%%", (value, percent) => {
        expect(aheadOf(value, deciles)).toBe(percent);
    });

    it("says nothing below the 10th percentile, and copes with two equal ones", () => {
        expect(aheadOf(99.9, deciles)).toBeNull();
        expect(aheadOf(110, [100, 110, 110, 130, 140, 150, 160, 170, 180])).toBe(30);
    });
});
