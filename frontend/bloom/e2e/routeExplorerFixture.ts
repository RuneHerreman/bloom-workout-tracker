import { ACTIVITY_ID } from "./activityFixture.ts";

type LatLon = readonly [number, number];

/** Google polyline encoding (precision 5), written out here so the suite imports nothing from src/. */
export function encodePolyline(points: readonly LatLon[]): string {
    let prevLat = 0, prevLon = 0, out = "";
    const put = (value: number) => {
        let v = value < 0 ? ~(value << 1) : value << 1;
        while (v >= 0x20) { out += String.fromCharCode((0x20 | (v & 0x1f)) + 63); v >>= 5; }
        out += String.fromCharCode(v + 63);
    };
    for (const [lat, lon] of points) {
        const la = Math.round(lat * 1e5), lo = Math.round(lon * 1e5);
        put(la - prevLat); put(lo - prevLon);
        prevLat = la; prevLon = lo;
    }
    return out;
}

/** Routes for the explorer: the API is mocked, so the suite doesn't depend on processed routes in the seed. */
export interface FixtureRoute { workoutId: string; startedAt: string; sport: string; distanceM: number; polyline: string; exerciseOrder: number }

const uuid = (i: number) => `00000000-0000-4000-9000-${String(i).padStart(12, "0")}`;

function wobble(origin: LatLon, points: number, seed: number): LatLon[] {
    const out: LatLon[] = [];
    let lat = origin[0], lon = origin[1];
    for (let i = 0; i < points; i++) {
        lat += 0.0004 + Math.sin(i / 9 + seed) * 0.00045;
        lon += 0.0003 * Math.cos(i / 13 + seed);
        out.push([lat, lon]);
    }
    return out;
}

/** `count` activities around Ghent: every third a ride, alternating 2025 and 2026. */
export function manyRoutes(count: number): FixtureRoute[] {
    return Array.from({ length: count }, (_, i) => ({
        workoutId: uuid(i),
        startedAt: `${2025 + (i % 2)}-${String(1 + (i % 12)).padStart(2, "0")}-${String(1 + (i % 27)).padStart(2, "0")}T08:00:00Z`,
        sport: i % 3 === 0 ? "Ride" : "Run",
        distanceM: 4000 + i * 25,
        polyline: encodePolyline(wobble([51.05 + (i % 7) * 0.002, 3.72 + (i % 5) * 0.002], 200, i)),
        exerciseOrder: 0,
    }));
}

/** Expected counts for `manyRoutes`, so the tests don't re-derive them by hand. */
export const countWhere = (routes: FixtureRoute[], sport: string, year: string) =>
    routes.filter(r => r.sport === sport && r.startedAt.startsWith(year)).length;

const LINE: LatLon[] = [[51.05, 3.70], [51.05, 3.74]];

/** Four activities along one straight line (the first is the one with streams mocked in activityFixture), so the map's centre sits on all of them. */
export function overlappingRoutes(): FixtureRoute[] {
    const line = encodePolyline(LINE);
    return [
        { workoutId: ACTIVITY_ID, startedAt: "2026-11-21T08:30:00Z", sport: "Run", distanceM: 5200, polyline: line, exerciseOrder: 0 },
        { workoutId: uuid(901), startedAt: "2026-10-02T08:30:00Z", sport: "Run", distanceM: 8100, polyline: line, exerciseOrder: 0 },
        { workoutId: uuid(902), startedAt: "2025-05-12T17:00:00Z", sport: "Run", distanceM: 10400, polyline: line, exerciseOrder: 0 },
        { workoutId: uuid(903), startedAt: "2025-04-01T17:00:00Z", sport: "Ride", distanceM: 30000, polyline: encodePolyline([[51.05, 3.70], [51.05, 3.76]]), exerciseOrder: 0 },
    ];
}
