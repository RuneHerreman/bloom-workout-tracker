import { describe, expect, it } from "vitest";
import { chartBetween } from "./motion.ts";

interface Row { t: number; line?: number; band?: [number, number]; name?: string }
const from = (rows: Row[]) => ({ rows, scale: { x: [0, 10] as [number, number], y: [0, 100] as [number, number] }, moving: false });
const scale = { x: [0, 20] as [number, number], y: [0, 50] as [number, number] };

describe("chartBetween", () => {
    it("moves each point and both scales from the old picture to the new one", () => {
        const old = from([{ t: 0, line: 10 }, { t: 10, line: 20 }]), next: Row[] = [{ t: 0, line: 30 }, { t: 10, line: 40 }];
        expect(chartBetween(old, next, scale, "t", 0).rows).toEqual(old.rows);
        expect(chartBetween(old, next, scale, "t", 0.5)).toEqual({ rows: [{ t: 0, line: 20 }, { t: 10, line: 30 }], scale: { x: [0, 15], y: [0, 75] }, moving: true });
        expect(chartBetween(old, next, scale, "t", 1).rows).toEqual(next);
    });

    it("starts a new point where the old line stood there", () => {
        const old = from([{ t: 0, line: 10 }, { t: 10, line: 20 }]);
        expect(chartBetween(old, [{ t: 5, line: 99 }], scale, "t", 0).rows).toContainEqual({ t: 5, line: 15 });
    });

    it("opens a band that wasn't there yet from its middle, and leaves gaps and words alone", () => {
        const old = from([{ t: 0, line: 10 }]);
        expect(chartBetween(old, [{ t: 0, band: [2, 6], name: "a" }], scale, "t", 0.5).rows).toEqual([{ t: 0, band: [3, 5], name: "a" }]);
    });

    it("lets what falls outside the new range slide off", () => {
        const old = from([{ t: 0, line: 1 }, { t: 5, line: 2 }, { t: 10, line: 3 }]);
        expect(chartBetween(old, [{ t: 5, line: 2 }], scale, "t", 0.5).rows.map(r => r.t)).toEqual([0, 5, 10]);
    });
});
