import { describe, expect, it } from "vitest";
import { smoothPath } from "./curve.ts";

/** Points along each cubic of the path. */
function sample(d: string): [number, number][][] {
    const n = [...d.matchAll(/-?[\d.]+/g)].map(m => Number(m[0]));
    const out: [number, number][][] = [];
    let [x, y] = n;
    for (let i = 2; i < n.length; i += 6) {
        const [x1, y1, x2, y2, x3, y3] = n.slice(i, i + 6);
        const b = (a: number, c: number, e: number, f: number, k: number) => (1 - k) ** 3 * a + 3 * (1 - k) ** 2 * k * c + 3 * (1 - k) * k * k * e + k ** 3 * f;
        out.push(Array.from({ length: 21 }, (_, j) => [b(x, x1, x2, x3, j / 20), b(y, y1, y2, y3, j / 20)]));
        [x, y] = [x3, y3];
    }
    return out;
}

describe("smoothPath", () => {
    it("never leaves the range of the two readings it connects", () => {
        const p: [number, number][] = [[0, 80], [10, 60], [14, 95], [40, 95], [55, 20], [60, 70], [90, 69]];
        const parts = sample(smoothPath(p));
        expect(parts).toHaveLength(p.length - 1);
        parts.forEach((part, i) => {
            const lo = Math.min(p[i][1], p[i + 1][1]), hi = Math.max(p[i][1], p[i + 1][1]);
            for (const [, y] of part) { expect(y).toBeGreaterThanOrEqual(lo - 0.15); expect(y).toBeLessThanOrEqual(hi + 0.15); }
        });
    });
    it("draws nothing, a point or a straight line for fewer than three points", () => {
        expect(smoothPath([])).toBe("");
        expect(smoothPath([[1, 2]])).toBe("M1.0,2.0");
        expect(smoothPath([[1, 2], [3, 4]])).toBe("M1.0,2.0L3.0,4.0");
    });
});
