import type { RoutePolylineData } from "./api.ts";
import { encodePolyline, type LatLon } from "./routeGeometry.ts";

/** Synthetic tracks for the route tests. */
/** A wobbly out-and-back track of `n` points starting at `origin`. */
function fakeTrack(origin: LatLon, n: number, seed = 1): LatLon[] {
    const pts: LatLon[] = [];
    let lat = origin[0], lon = origin[1];
    for (let i = 0; i < n; i++) {
        const turn = Math.sin(i / 9 + seed) * 0.00045;
        lat += 0.0004 + turn;
        lon += 0.0003 * Math.cos(i / 13 + seed);
        pts.push([lat, lon]);
    }
    return pts;
}

export function fakeRoute(i: number, origin: LatLon = [51.05, 3.72], points = 200): RoutePolylineData {
    return {
        workoutId: `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`,
        startedAt: new Date(Date.UTC(2024 + (i % 3), i % 12, 1 + (i % 27), 8)).toISOString(),
        sport: i % 4 === 0 ? "Ride" : "Run",
        distanceM: 5000 + i * 10,
        polyline: encodePolyline(fakeTrack(origin, points, i)),
        exerciseOrder: 0,
    };
}
