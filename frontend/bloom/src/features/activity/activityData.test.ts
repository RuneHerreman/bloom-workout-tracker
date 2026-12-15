import { describe, expect, it } from "vitest";
import { averageSpeedMps, computeSplits, formatClock, formatPaceMinKm, hasValues, interpolate, maxSpeedMps, nearestIndex, normalizeStreams, smooth, speedSeries } from "./activityData.ts";

function wire(over: Record<string, unknown> = {}) {
    // 3 km at a steady 5:00/km, one sample per 100 m.
    const n = 31;
    return {
        workoutId: "w", sport: "run", startedAt: "2026-01-01T00:00:00Z",
        stats: { distanceM: "3000", elapsedSeconds: 900, movingSeconds: 900, elevationGainM: null, elevationLossM: null, avgHr: null, maxHr: null, avgCadence: null, avgPowerW: null },
        count: n,
        distanceM: Array.from({ length: n }, (_, i) => String(i * 100)),
        timeS: Array.from({ length: n }, (_, i) => i * 30),
        lat: Array.from({ length: n }, (_, i) => 51 + i * 1e-4),
        lon: Array.from({ length: n }, () => 3),
        eleM: null, hr: Array.from({ length: n }, (_, i) => 140 + i), cadence: null, powerW: null, speedMps: null,
        ...over,
    };
}

describe("normalizeStreams", () => {
    it("turns number-or-string columns into numbers and keeps absent streams null", () => {
        const s = normalizeStreams(wire());
        expect(s.distanceM[10]).toBe(1000);
        expect(s.stats.distanceM).toBe(3000);
        expect(s.cadence).toBeNull();
    });

    it("carries the clock forward over a gap", () => {
        const s = normalizeStreams(wire({ timeS: [0, 30, null, 90, 120, ...Array(26).fill(150)] }));
        expect(s.timeS!.slice(0, 5)).toEqual([0, 30, 30, 90, 120]);
    });

    it("has no clock when the file has none", () => {
        expect(normalizeStreams(wire({ timeS: null })).timeS).toBeNull();
    });
});

describe("series helpers", () => {
    it("needs two readings to count as data", () => {
        expect(hasValues(null)).toBe(false);
        expect(hasValues([null, 5, null])).toBe(false);
        expect(hasValues([null, 5, 6])).toBe(true);
    });

    it("smooths without bridging gaps", () => {
        expect(smooth([1, 3, null, 5], 1)).toEqual([2, 2, null, 5]);
    });

    it("finds the nearest sample", () => {
        const xs = [0, 1, 2, 10];
        expect(nearestIndex(xs, 1.4)).toBe(1);
        expect(nearestIndex(xs, 7)).toBe(3);
        expect(nearestIndex(xs, -5)).toBe(0);
    });

    it("interpolates linearly", () => {
        expect(interpolate([0, 100, 200], [0, 30, 60], 150)).toBeCloseTo(45);
    });

    it("derives speed from distance over time when none is recorded", () => {
        const speed = speedSeries(normalizeStreams(wire()))!;
        expect(speed[15]).toBeCloseTo(100 / 30, 3);
    });
});

describe("average and top speed", () => {
    /** A track from [seconds, metres] points. */
    const track = (points: [number, number][], sport = "run") => {
        const base = normalizeStreams(wire() as never);
        return { ...base, sport, count: points.length, timeS: points.map(p => p[0]), distanceM: points.map(p => p[1]) };
    };

    it("averages over moving time, not over the samples", () => {
        const s = track([[0, 0], [10, 100]]);
        expect(averageSpeedMps({ ...s, stats: { ...s.stats, distanceM: 1000, movingSeconds: 250, elapsedSeconds: 400 } })).toBe(4);
        expect(averageSpeedMps({ ...s, stats: { ...s.stats, distanceM: 1000, movingSeconds: null, elapsedSeconds: null } })).toBeNull();
    });

    it("takes the fastest ten seconds, also between samples", () => {
        // 3 m/s, then 6 m/s for 12 s, then 3 m/s.
        expect(maxSpeedMps(track([[0, 0], [20, 60], [32, 132], [52, 192]]))).toBeCloseTo(6);
        // Only 5 s at 6 m/s: the other 5 s are at 3.
        expect(maxSpeedMps(track([[0, 0], [20, 60], [25, 90], [45, 150]]))).toBeCloseTo(4.5);
    });

    it("leaves out a GPS jump and the windows around it", () => {
        expect(maxSpeedMps(track([[0, 0], [20, 60], [21, 160], [41, 220]]))).toBeCloseTo(3);
        // Distance without the clock moving is a jump too.
        expect(maxSpeedMps(track([[0, 0], [20, 60], [20, 90], [40, 150]]))).toBeCloseTo(3);
    });

    it("allows a ride what it doesn't allow a run", () => {
        const fast: [number, number][] = [[0, 0], [10, 150], [20, 300]];
        expect(maxSpeedMps(track(fast, "Gravel Cycling"))).toBeCloseTo(15);
        expect(maxSpeedMps(track(fast, "Outdoor Run"))).toBeNull();
    });

    it("has none without a clock or ten seconds of track", () => {
        expect(maxSpeedMps({ ...track([[0, 0], [20, 60]]), timeS: null })).toBeNull();
        expect(maxSpeedMps(track([[0, 0], [8, 40]]))).toBeNull();
    });
});

describe("splits", () => {
    it("cuts a steady run into even kilometres", () => {
        const splits = computeSplits(normalizeStreams(wire()));
        expect(splits.map(s => s.km)).toEqual([1, 2, 3]);
        expect(splits.every(s => Math.abs(s.seconds - 300) < 1)).toBe(true);
        expect(splits[0].avgHr).toBeCloseTo(145, 0);
        expect(splits[1].startIdx).toBe(10);
    });

    it("keeps a partial last kilometre and drops a sliver", () => {
        const long = normalizeStreams(wire({ distanceM: Array.from({ length: 31 }, (_, i) => i * 100 * 1.04) }));
        const splits = computeSplits(long);
        expect(splits).toHaveLength(4);
        expect(splits[3].distanceM).toBeLessThan(200);
    });

    it("needs a clock", () => {
        expect(computeSplits(normalizeStreams(wire({ timeS: null })))).toEqual([]);
    });
});

describe("formatting", () => {
    it("formats clocks and paces", () => {
        expect(formatClock(65)).toBe("1:05");
        expect(formatClock(3725)).toBe("1:02:05");
        expect(formatPaceMinKm(5.5)).toBe("5:30");
        expect(formatPaceMinKm(5.999)).toBe("6:00");
        expect(formatPaceMinKm(Infinity)).toBe("–");
    });
});
