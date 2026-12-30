import { describe, expect, it } from "vitest";
import { nightAverage, nightHeart, stageHeart, stretchHeart } from "./nightHeart.ts";

const at = (local: string) => new Date(local).toISOString();
const night = { start: at("2026-12-29T23:00:00"), end: at("2026-12-30T01:00:00") };
const day = (date: string, slots: [number, number][]) => ({ date, minutes: 1440, slots: slots.map(([minute, bpm]) => ({ minute, bpm })), detail: null, avgBpm: null, minBpm: null, maxBpm: null });
// 22:55 and 01:00 lie outside the night.
const days = [day("2026-12-29", [[1375, 80], [1380, 60], [1385, 58]]), day("2026-12-30", [[0, 50], [5, 52], [60, 90]])];

describe("heart rate over a night", () => {
    const points = nightHeart(days, night);

    it("runs over midnight and leaves out what lies before and after the sleep", () => {
        expect(points.filter(p => p.value != null)).toEqual([{ min: 2.5, value: 60 }, { min: 7.5, value: 58 }, { min: 62.5, value: 50 }, { min: 67.5, value: 52 }]);
        expect(nightAverage(points)).toBe(55);
    });

    it("breaks the line where readings are missing", () => {
        expect(points.map(p => p.value)).toEqual([60, 58, null, 50, 52]);
    });

    it("averages over a stretch, and over all of a stage", () => {
        const stages = [{ stage: "Light" as const, startMin: 0, endMin: 10 }, { stage: "Deep" as const, startMin: 10, endMin: 60 }, { stage: "Light" as const, startMin: 60, endMin: 70 }];
        expect(stretchHeart(points, stages[0])).toBe(59);
        expect(stretchHeart(points, stages[1])).toBeNull();
        expect(stageHeart(points, stages, "Light")).toBe(55);
        expect(stageHeart(points, stages, "Deep")).toBeNull();
    });

    it("gives a stretch shorter than a slot the reading around it", () => {
        expect(stretchHeart(points, { startMin: 3, endMin: 5 })).toBe(60);
    });

    it("is empty for a night without readings", () => {
        expect(nightHeart([day("2026-12-29", [[600, 70]])], night)).toEqual([]);
        expect(nightAverage([])).toBeNull();
    });
});
