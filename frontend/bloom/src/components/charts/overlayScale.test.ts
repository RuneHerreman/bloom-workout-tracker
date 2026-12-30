import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { overlayScale } from "./overlayScale.ts";

describe("the scale of the line behind a chart", () => {
    it("runs from the lowest to the highest value", () => {
        expect(overlayScale([50, 62, 55])).toEqual([50, 62]);
    });

    it("keeps next to nothing a ripple: 40 grams on 80 kilos doesn't cross the plot", () => {
        const [lo, hi] = overlayScale([80.31, 80.27]);
        expect(hi - lo).toBeCloseTo(80.29 * 0.02, 5);
        expect((80.31 - 80.27) / (hi - lo)).toBeLessThan(0.05);
    });

    it("has a height for one value, for zeros and for nothing at all", () => {
        for (const values of [[7], [0, 0], []]) {
            const [lo, hi] = overlayScale(values);
            expect(hi).toBeGreaterThan(lo);
        }
    });
});

describe("the grey of that line", () => {
    const css = readFileSync("src/assets/css/shared.css", "utf8");
    const tokens = (name: string) => [...css.matchAll(new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})`, "g"))].map(m => m[1]);
    const light = (hex: string) => {
        const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(c => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };

    it("stands out 3:1 from a card in light and dark mode", () => {
        const line = tokens("chart-overlay"), card = tokens("surface-lighter");
        expect(line).toHaveLength(2);
        line.forEach((hex, i) => {
            const [a, b] = [light(hex), light(card[i])].sort((x, y) => y - x);
            expect((a + 0.05) / (b + 0.05)).toBeGreaterThanOrEqual(3);
        });
    });
});
