import { describe, expect, it } from "vitest";
import { elevationChange, rangeStats, sameRange, toRange } from "./rangeStats.ts";
import type { Streams } from "./activityData.ts";

function streams(over: Partial<Streams> = {}): Streams {
    const n = 11; // 100 m and 30 s apart
    return {
        workoutId: "w", sport: "run", startedAt: "2026-01-01T00:00:00Z",
        stats: { distanceM: 1000, elapsedSeconds: 300, movingSeconds: 300, elevationGainM: null, elevationLossM: null, avgHr: null, maxHr: null, avgCadence: null, avgPowerW: null },
        count: n,
        distanceM: Array.from({ length: n }, (_, i) => i * 100),
        timeS: Array.from({ length: n }, (_, i) => i * 30),
        lat: Array(n).fill(51), lon: Array(n).fill(3),
        eleM: null, hr: Array.from({ length: n }, (_, i) => 140 + i * 2), cadence: null, powerW: null, speedMps: null,
        ...over,
    };
}

describe("toRange", () => {
    it("orders and clamps the indices", () => {
        expect(toRange(7, 3, 11)).toEqual({ start: 3, end: 7 });
        expect(toRange(-4, 50, 11)).toEqual({ start: 0, end: 10 });
    });
    it("is nothing when it covers fewer than two samples", () => {
        expect(toRange(4, 4, 11)).toBeNull();
    });
    it("compares ranges by value", () => {
        expect(sameRange({ start: 1, end: 2 }, { start: 1, end: 2 })).toBe(true);
        expect(sameRange({ start: 1, end: 2 }, { start: 1, end: 3 })).toBe(false);
        expect(sameRange(null, null)).toBe(true);
        expect(sameRange(null, { start: 1, end: 2 })).toBe(false);
    });
});

describe("rangeStats", () => {
    it("measures distance, time, pace and heart rate over the stretch", () => {
        const r = rangeStats(streams(), { start: 2, end: 6 });
        expect(r.distanceM).toBe(400);
        expect(r.seconds).toBe(120);
        expect(r.avgSpeedMps).toBeCloseTo(400 / 120);
        expect(r.avgHr).toBe(148);   // 144..152 step 2
        expect(r.maxHr).toBe(152);
    });

    it("leaves out what the file doesn't have", () => {
        const r = rangeStats(streams({ timeS: null, hr: null }), { start: 0, end: 10 });
        expect(r.distanceM).toBe(1000);
        expect(r.seconds).toBeNull();
        expect(r.avgSpeedMps).toBeNull();
        expect(r.avgHr).toBeNull();
        expect(r.gainM).toBeNull();
    });

    it("ignores missing heart-rate readings", () => {
        const hr = Array(11).fill(null); hr[3] = 100; hr[4] = 120;
        expect(rangeStats(streams({ hr }), { start: 2, end: 5 }).avgHr).toBe(110);
    });

    it("has no speed when no time passed", () => {
        expect(rangeStats(streams({ timeS: Array(11).fill(5) }), { start: 1, end: 4 }).avgSpeedMps).toBeNull();
    });

    it("sums climbing and descending of the stretch only", () => {
        const eleM = [0, 10, 20, 15, 5, 5, 30, 30, 30, 30, 30];
        const r = rangeStats(streams({ eleM }), { start: 1, end: 5 });
        expect(r.gainM).toBe(10);   // 10 -> 20
        expect(r.lossM).toBe(15);   // 20 -> 5
    });
});

describe("elevationChange", () => {
    const apart = [0, 100, 200, 300, 400, 500];
    it("ignores wobble below the noise threshold", () => {
        expect(elevationChange(apart, [100, 101, 99.8, 101.5, 100], 0, 4)).toEqual({ gainM: 0, lossM: 0 });
    });
    it("counts a slow steady climb once it adds up past the threshold", () => {
        const r = elevationChange(apart, [0, 0.8, 1.6, 2.4, 3.2, 4], 0, 5)!;
        expect(r.gainM).toBeCloseTo(4);
        expect(r.lossM).toBe(0);
    });
    it("skips gaps and needs two readings", () => {
        expect(elevationChange(apart, [null, 10, null, 14], 0, 3)).toEqual({ gainM: 4, lossM: 0 });
        expect(elevationChange(apart, [null, 10, null], 0, 2)).toBeNull();
    });
});
