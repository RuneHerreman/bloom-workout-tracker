import { describe, expect, it } from "vitest";
import { averageEvery, heartRateCloseUps } from "./closeUps.ts";

const headline = (t: number, bpm: number | null) => ({ label: String(t), value: String(bpm) });

describe("heart rate close-ups", () => {
    it("averages what was measured and leaves the rest empty", () => {
        expect(averageEvery([60, null, 63, null, null, null], 3)).toEqual([62, null]);
    });

    it("goes from minutes to every reading, on the same time axis as the five-minute slots", () => {
        const [minutes, readings] = heartRateCloseUps(Array<number>(17_280).fill(60), 5, headline);
        expect([minutes.points.length, minutes.per, minutes.upTo]).toEqual([1440, 5, 48]);
        expect([readings.points.length, readings.per, readings.upTo]).toEqual([17_280, 60, 6]);
        expect(readings.points[60].t).toBe(1);
        expect(readings.pointHeadline(90).label).toBe("1.5");
    });

    it("stops at minutes for a source that measures once a minute", () => {
        expect(heartRateCloseUps(Array.from({ length: 17_280 }, (_, i) => (i % 12 ? null : 60)), 5, headline)).toHaveLength(1);
    });
});
