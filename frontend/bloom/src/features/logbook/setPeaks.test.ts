import { describe, expect, it } from "vitest";
import { assignInOrder, bpmNear, detectPeaks, guessPeaks, withDropSets, type HrPoint } from "./setPeaks.ts";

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

    // Four efforts at 2, 6, 10 and 14 minutes, from a resting 90 bpm.
    const fourEfforts: HrPoint[] = Array.from({ length: 180 }, (_, i) => {
        const second = i * 6;
        const near = [120, 360, 600, 840].some(c => Math.abs(second - c) <= 30);
        return { second, bpm: near ? 140 : 90 };
    });

    it("lets a warm-up use up its own peak without getting one", () => {
        const sets = [{ exerciseOrder: 1, setOrder: 1, marker: "WarmUp" }, { exerciseOrder: 1, setOrder: 2 }, { exerciseOrder: 1, setOrder: 3 }, { exerciseOrder: 1, setOrder: 4 }];
        const guess = guessPeaks(sets, fourEfforts);
        expect(guess.map(p => p.setOrder)).toEqual([2, 3, 4]);
        expect(guess[0].second).toBeGreaterThan(300); // the second effort, not the warm-up's
    });

    it("gives a drop set its set's peak", () => {
        const sets = [{ exerciseOrder: 1, setOrder: 1 }, { exerciseOrder: 1, setOrder: 2, marker: "DropSet" }, { exerciseOrder: 1, setOrder: 3 }];
        const guess = guessPeaks(sets, fourEfforts);
        expect(guess.find(p => p.setOrder === 2)!.second).toBe(guess.find(p => p.setOrder === 1)!.second);
        const moved = withDropSets(sets, [{ exerciseOrder: 1, setOrder: 1, second: 400 }, { exerciseOrder: 1, setOrder: 3, second: 700 }]);
        expect(moved).toEqual([
            { exerciseOrder: 1, setOrder: 1, second: 400 }, { exerciseOrder: 1, setOrder: 2, second: 400 }, { exerciseOrder: 1, setOrder: 3, second: 700 },
        ]);
    });

    it("drops warm-ups first when there are fewer peaks than efforts", () => {
        const sets = [{ exerciseOrder: 1, setOrder: 1, marker: "WarmUp" }, ...[2, 3, 4, 5].map(o => ({ exerciseOrder: 1, setOrder: o }))];
        expect(guessPeaks(sets, fourEfforts).map(p => p.setOrder)).toEqual([2, 3, 4, 5]);
    });
});
