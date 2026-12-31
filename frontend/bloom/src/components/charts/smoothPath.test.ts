import { describe, expect, it } from "vitest";
import { smoothPath } from "./smoothPath.ts";

const numbers = (d: string) => [...d.matchAll(/(-?[\d.]+),(-?[\d.]+)/g)].map(m => [Number(m[1]), Number(m[2])]);

describe("smoothPath", () => {
    const readings: [number, number][] = [[0, 60], [10, 61], [20, 38], [30, 62], [40, 62], [50, 90]];

    it("goes through every reading", () => {
        const points = numbers(smoothPath(readings));
        // One start, then two control points and the reading per stretch.
        expect(points.filter((_, i) => i % 3 === 0)).toEqual(readings);
    });

    it("never bends outside the two readings it joins, in either direction", () => {
        for (const p of [readings, [...readings].reverse()]) {
            const points = numbers(smoothPath(p));
            for (let i = 0; i + 3 < points.length; i += 3) {
                const [from, a, b, to] = points.slice(i, i + 4).map(([, y]) => y);
                for (const y of [a, b]) {
                    expect(y).toBeGreaterThanOrEqual(Math.min(from, to));
                    expect(y).toBeLessThanOrEqual(Math.max(from, to));
                }
            }
        }
    });

    it("draws nothing without points, and only moves for one", () => {
        expect(smoothPath([])).toBe("");
        expect(smoothPath([[1, 2]])).toBe("M1.0,2.0");
    });
});
