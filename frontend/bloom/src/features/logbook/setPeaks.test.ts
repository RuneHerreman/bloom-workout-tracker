import { describe, expect, it } from "vitest";
import { assignInOrder, bpmNear, detectPeaks, type HrPoint } from "./setPeaks.ts";

/** Rest at 90, a set every three minutes peaking at 140, 135 and 150. */
const trace: HrPoint[] = [];
for (let s = 0; s <= 600; s += 10) {
    const set = [120, 300, 480].find(p => Math.abs(s - p) <= 30);
    const peak = set === 120 ? 140 : set === 300 ? 135 : set === 480 ? 150 : 90;
    trace.push({ second: s, bpm: set == null ? 90 : Math.round(peak - Math.abs(s - set!)) });
}

describe("set peaks", () => {
    it("finds one peak per effort, in time order", () => {
        expect(detectPeaks(trace, 3)).toEqual([120, 300, 480]);
    });

    it("keeps the highest rises when there are more peaks than sets", () => {
        expect(detectPeaks(trace, 2)).toEqual([120, 480]);
    });

    it("ignores a flat trace", () => {
        expect(detectPeaks(trace.map(p => ({ ...p, bpm: 90 })), 3)).toEqual([]);
    });

    it("gives the sets their peaks in logged order and reads the peak heart rate", () => {
        const sets = [{ exerciseOrder: 0, setOrder: 0 }, { exerciseOrder: 0, setOrder: 1 }, { exerciseOrder: 1, setOrder: 0 }, { exerciseOrder: 1, setOrder: 1 }];
        expect(assignInOrder(sets, [120, 300, 480])).toEqual([
            { exerciseOrder: 0, setOrder: 0, second: 120 }, { exerciseOrder: 0, setOrder: 1, second: 300 }, { exerciseOrder: 1, setOrder: 0, second: 480 },
        ]);
        expect(bpmNear(trace, 480)).toBe(150);
    });
});
