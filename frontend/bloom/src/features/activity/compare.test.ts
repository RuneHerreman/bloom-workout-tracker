import { describe, expect, it } from "vitest";
import { encodePolyline, type LatLon } from "../routes/routeGeometry.ts";
import type { RoutePolylineData } from "../routes/api.ts";
import { alignOnDistance, positionAt, similarRoutes, timeGap } from "./compare.ts";
import type { Streams } from "./activityData.ts";

/** An L-shaped track: north, then east. */
const track: LatLon[] = [[51.0, 3.7], [51.01, 3.7], [51.01, 3.72]];

const route = (workoutId: string, points: LatLon[], extra: Partial<RoutePolylineData> = {}): RoutePolylineData => ({
    workoutId, exerciseOrder: 0, startedAt: "2026-11-01T08:00:00Z", sport: "Outdoor Run", distanceM: 2500,
    polyline: encodePolyline(points), ...extra,
});

describe("similarRoutes", () => {
    const shifted = track.map(([a, b]) => [a + 0.0002, b] as const);   // about 20 m of GPS drift

    it("suggests the same path, newest first, and leaves out other ones", () => {
        const data = [
            route("me", track),
            route("older", shifted, { startedAt: "2026-10-01T08:00:00Z" }),
            route("newer", track, { startedAt: "2026-10-20T08:00:00Z" }),
            route("elsewhere", track.map(([a, b]) => [a + 0.05, b] as const)),
            route("backwards", [...track].reverse()),
            route("ride", track, { sport: "Outdoor Ride" }),
            route("longer", track, { distanceM: 5000 }),
        ];
        expect(similarRoutes(data, { workoutId: "me" }).map(r => r.workoutId)).toEqual(["newer", "older"]);
    });

    it("has nothing for a workout without a route", () => {
        expect(similarRoutes([route("older", track)], { workoutId: "me" })).toEqual([]);
    });
});

const streams = (distanceM: number[], timeS: number[] | null) =>
    ({ distanceM, timeS, lat: distanceM.map(d => d / 1000), lon: distanceM.map(() => 0) }) as unknown as Streams;

describe("two activities on one distance axis", () => {
    it("reads the other one's values at these distances", () => {
        expect(alignOnDistance([0, 100, 200], [10, 20, 30], [0, 50, 200, 250])).toEqual([10, 15, 30, null]);
    });

    it("gives the seconds ahead at the same distance", () => {
        const mine = streams([0, 100, 200], [0, 30, 60]);
        const other = streams([0, 200], [0, 80]);
        expect(timeGap(mine, other)).toEqual([0, 10, 20]);
        expect(timeGap(mine, streams([0, 200], null))).toBeNull();
    });

    it("puts the other marker where it was at that moment", () => {
        const other = streams([0, 100, 200], [0, 40, 80]);
        expect(positionAt(other, 20)[0]).toBeCloseTo(0.05);
        expect(positionAt(other, 500)[0]).toBeCloseTo(0.2);
    });
});
