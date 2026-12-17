// The maths behind comparing two activities (#54): which ones follow the same route, and the second activity's
// streams laid along the first one's distance axis, so one cursor index drives both.

import { boundsOf, decodePolyline, routesNear, toExplorerRoute, type ExplorerRoute, type LatLon } from "../routes/routeGeometry.ts";
import type { RoutePolylineData } from "../routes/api.ts";
import { interpolate, isSpeedSport, nearestIndex, type Series, type Streams } from "./activityData.ts";

/** How far apart two tracks may run and still be the same road: GPS drift plus the polyline's simplification. */
const SAME_PATH_M = 60;
/** Both tracks must cover this much of each other. */
const MIN_SHARED = 0.8;
const SAMPLES = 60;

/** `count` points spread evenly along a track, by length. */
export function alongTrack(coords: Float64Array, count = SAMPLES): LatLon[] {
    const k = Math.cos((coords[0] * Math.PI) / 180);
    const lengths = [0];
    for (let i = 2; i + 1 < coords.length; i += 2)
        lengths.push(lengths[lengths.length - 1] + Math.hypot(coords[i] - coords[i - 2], (coords[i + 1] - coords[i - 1]) * k));
    const total = lengths[lengths.length - 1];
    return Array.from({ length: count }, (_, n) => {
        const at = (total * n) / (count - 1);
        let i = 1;
        while (i < lengths.length - 1 && lengths[i] < at) i++;
        const span = lengths[i] - lengths[i - 1];
        const f = span > 0 ? Math.min(1, (at - lengths[i - 1]) / span) : 0;
        const a = (i - 1) * 2, b = i * 2;
        return [coords[a] + (coords[b] - coords[a]) * f, coords[a + 1] + (coords[b + 1] - coords[a + 1]) * f] as const;
    });
}

const metres = (a: LatLon, b: LatLon) => Math.hypot(a[0] - b[0], (a[1] - b[1]) * Math.cos((a[0] * Math.PI) / 180)) * 111_320;

const shared = (points: readonly LatLon[], route: ExplorerRoute) =>
    points.filter(p => routesNear([route], p, SAME_PATH_M).length > 0).length / points.length;

/** The same roads, about as far, and in the same direction (a reversed loop would make the time gap meaningless). */
export function isSameRoute(a: ExplorerRoute, b: ExplorerRoute): boolean {
    const ratio = b.distanceKm / a.distanceKm;
    if (!(ratio >= 0.8 && ratio <= 1.25)) return false;
    const onA = alongTrack(a.coords), onB = alongTrack(b.coords);
    if (shared(onA, b) < MIN_SHARED || shared(onB, a) < MIN_SHARED) return false;
    const quarter = Math.round(SAMPLES / 4);
    return metres(onA[quarter], onB[quarter]) <= metres(onA[SAMPLES - 1 - quarter], onB[quarter]) + 100;
}

export interface RouteRef { workoutId: string; exercise?: number }

/**
 * The other activities that follow the same route as `current`, newest first. Without an exercise, `current` is the
 * workout's first route. Rides are only compared with rides, and runs and walks with each other.
 */
export function similarRoutes(data: readonly RoutePolylineData[], current: RouteRef): ExplorerRoute[] {
    const own = data.filter(r => r.workoutId === current.workoutId);
    if (own.length === 0) return [];
    const order = current.exercise ?? Math.min(...own.map(r => Number(r.exerciseOrder)));
    const mine = own.find(r => Number(r.exerciseOrder) === order);
    const reference = mine && toExplorerRoute(mine);
    if (!mine || !reference) return [];
    return data
        .filter(r => r !== mine && isSpeedSport(r.sport) === isSpeedSport(mine.sport))
        // Cheap check before decoding: a route of another length is never the same one.
        .filter(r => Math.abs(Number(r.distanceM) / Number(mine.distanceM) - 1) <= 0.25)
        .flatMap(r => {
            const coords = decodePolyline(r.polyline);
            if (coords.length < 4) return [];
            const other: ExplorerRoute = {
                id: `${r.workoutId}:${r.exerciseOrder}`, workoutId: r.workoutId, exercise: Number(r.exerciseOrder),
                startedAt: r.startedAt, sport: r.sport, distanceKm: Number(r.distanceM) / 1000, coords, bounds: boundsOf(coords),
            };
            return isSameRoute(reference, other) ? [other] : [];
        })
        .sort((a, b) => b.startedAt.localeCompare(a.startedAt));
}

/** `values` (sampled at `distances`) read at each of `at`; null past the end of the track and across gaps. */
export function alignOnDistance(distances: readonly number[], values: Series, at: readonly number[]): Series {
    const last = distances[distances.length - 1];
    return at.map(x => {
        if (x > last) return null;
        const i = nearestIndex(distances, x);
        const j = distances[i] <= x ? Math.min(i + 1, distances.length - 1) : Math.max(i - 1, 0);
        const a = values[i], b = values[j];
        if (a == null) return null;
        const span = distances[j] - distances[i];
        return b == null || span === 0 ? a : a + ((b - a) * (x - distances[i])) / span;
    });
}

/**
 * Seconds `current` is ahead of `other` at each of its samples (negative: behind), both measured from their own start
 * at the same distance. Null when either has no clock.
 */
export function timeGap(current: Streams, other: Streams): Series | null {
    if (!current.timeS || !other.timeS) return null;
    const theirs = alignOnDistance(other.distanceM, other.timeS, current.distanceM);
    return theirs.map((t, i) => (t == null ? null : t - current.timeS![i]));
}

/** Where `other` was `seconds` after its start; at the finish once it was done. */
export function positionAt(other: Streams, seconds: number): LatLon {
    const t = other.timeS!;
    const at = Math.min(Math.max(seconds, t[0]), t[t.length - 1]);
    return [interpolate(t, other.lat, at), interpolate(t, other.lon, at)];
}
