import { describe, expect, it } from "vitest";
import { hasDistance, hasGps, normalizeStreams } from "./activityData.ts";
import { summaryTiles } from "./summaryTiles.ts";

/** 20 minutes indoors with a heart-rate strap. */
const indoors = (distanceM: number) => normalizeStreams({
    workoutId: "w", sport: "bike", startedAt: "2026-01-01T00:00:00Z",
    stats: { distanceM, elapsedSeconds: 1200, movingSeconds: 1200, elevationGainM: null, elevationLossM: null, avgHr: 130, maxHr: 150, avgCadence: null, avgPowerW: null },
    count: 3, distanceM: [0, distanceM / 2, distanceM], timeS: [0, 600, 1200], lat: [], lon: [],
    eleM: null, hr: [120, 130, 140], cadence: null, powerW: null, speedMps: null, polyline: null,
});

describe("an activity without GPS", () => {
    it("has no positions, and a distance only when a sensor measured one", () => {
        expect(hasGps(indoors(6000))).toBe(false);
        expect(hasDistance(indoors(6000))).toBe(true);
        expect(hasDistance(indoors(0))).toBe(false);
    });

    it("leaves distance and speed out of the summary when nothing measured them", () => {
        const labels = summaryTiles(indoors(0)).map(tile => tile.label);
        expect(labels).toContain("Time");
        expect(labels).toContain("Avg HR");
        expect(labels.filter(l => /distance|speed|pace/i.test(l))).toEqual([]);
        expect(summaryTiles(indoors(6000)).map(tile => tile.label)).toContain("Distance");
    });
});
