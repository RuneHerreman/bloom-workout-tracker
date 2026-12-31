import { describe, expect, it } from "vitest";
import { averageEvery, extremesEvery, heartRateCloseUps, throughStandouts } from "./closeUps.ts";

const headline = (t: number, bpm: number | null) => ({ label: String(t), value: String(bpm) });

describe("heart rate close-ups", () => {
    it("averages what was measured and leaves the rest empty", () => {
        expect(averageEvery([60, null, 63, null, null, null], 3)).toEqual([61.5, null]);
    });

    it("keeps the lowest and highest of what was averaged", () => {
        expect(extremesEvery([60, 44, 63, null, null, null], 3)).toEqual([{ low: 44, high: 63 }, null]);
        const detail = Array.from({ length: 17_280 }, (_, i) => (i === 5 ? 38 : 60));
        const [minutes] = heartRateCloseUps(detail, 5, headline);
        expect(minutes.points.slice(0, 2).map(p => p.values)).toEqual([{ v: 38 }, { v: 60 }]);
    });

    describe("one line that loses no dip", () => {
        const calm = Array.from({ length: 9 }, () => ({ v: 70, low: 68, high: 72 }));
        const line = (slots: { v: number | null; low: number; high: number }[]) => throughStandouts(slots.map(s => s.v), slots.map(s => (s.v == null ? null : s)));

        it("goes through a reading that stands out, also when it fills half of what is averaged", () => {
            expect(line([...calm, { v: 69, low: 38, high: 72 }, ...calm])[9]).toBe(38);
            expect(line([...calm, { v: 54, low: 38, high: 72 }, ...calm])[9]).toBe(38);
            expect(line([...calm, { v: 72, low: 68, high: 95 }, ...calm])[9]).toBe(95);
        });

        it("still shows a small dip in a quiet night before a restless day", () => {
            const night = Array.from({ length: 30 }, () => ({ v: 50, low: 48, high: 52 })), restless = Array.from({ length: 60 }, () => ({ v: 75, low: 60, high: 90 }));
            const drawn = line([...night, { v: 49, low: 38, high: 52 }, ...night, ...restless]);
            expect(drawn[30]).toBe(38);
            expect(drawn.slice(61)).toEqual(Array(60).fill(75));
        });

        it("keeps the averages where nothing does: small wobbles, the start of a run, a restless day, nothing measured", () => {
            const run = Array.from({ length: 9 }, () => ({ v: 130, low: 128, high: 132 }));
            expect(line([...calm, { v: 100, low: 69, high: 131 }, ...run])[9]).toBe(100);
            expect(line(Array.from({ length: 9 }, (_, i) => ({ v: 70, low: 56 - i, high: 84 + i })))).toEqual(Array(9).fill(70));
            expect(line([...calm, { v: null, low: 0, high: 0 }, { v: 70, low: 63, high: 77 }]).slice(8)).toEqual([70, null, 70]);
        });
    });

    it("goes from minutes to every reading, on the same time axis as the five-minute slots", () => {
        const [minutes, readings] = heartRateCloseUps(Array<number>(17_280).fill(60), 5, headline);
        expect([minutes.points.length, minutes.per, minutes.upTo]).toEqual([1440, 5, 48]);
        expect([readings.points.length, readings.per, readings.upTo]).toEqual([17_280, 60, 12]);
        expect(readings.points[60].t).toBe(1);
        expect(readings.pointHeadline(90).label).toBe("1.5");
    });

    it("stops at minutes for a source that measures once a minute", () => {
        expect(heartRateCloseUps(Array.from({ length: 17_280 }, (_, i) => (i % 12 ? null : 60)), 5, headline)).toHaveLength(1);
    });
});
