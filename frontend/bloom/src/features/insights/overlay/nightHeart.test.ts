import { describe, expect, it } from "vitest";
import { nightReadingAt } from "../../../components/charts/nightReading.ts";
import { nightAverage, nightHeart, stageHeart } from "./nightHeart.ts";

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

    it("averages over all of a stage", () => {
        const stages = [{ stage: "Light" as const, startMin: 0, endMin: 10 }, { stage: "Deep" as const, startMin: 10, endMin: 60 }, { stage: "Light" as const, startMin: 60, endMin: 70 }];
        expect(stageHeart(points, stages, "Light")).toBe(55);
        expect(stageHeart(points, stages, "Deep")).toBeNull();
    });

    it("reads the line at any minute, not only at a stretch's middle", () => {
        expect(nightReadingAt(points, 0)?.value).toBe(60);
        expect(nightReadingAt(points, 6)?.value).toBe(58);
        expect(nightReadingAt(points, 70)?.value).toBe(52);
    });

    it("has no reading inside a break", () => {
        expect(nightReadingAt(points, 30)).toBeNull();
    });

    it("takes every minute when the readings are there, so a short dip stays", () => {
        // One value per five seconds from midnight: 60 bpm, with one minute at 41.
        const detail = Array.from({ length: 1440 * 12 }, (_, i) => (i >= 12 * 12 && i < 13 * 12 ? 41 : 60));
        const close = nightHeart([{ ...day("2026-12-30", [[0, 60], [5, 60], [10, 56]]), detail }], night);
        expect(close).toHaveLength(60);
        expect(Math.min(...close.map(p => p.value!))).toBe(41);
        expect(nightReadingAt(close, 72.5)?.value).toBe(41);
    });

    it("is empty for a night without readings", () => {
        expect(nightHeart([day("2026-12-29", [[600, 70]])], night)).toEqual([]);
        expect(nightAverage([])).toBeNull();
    });
});
