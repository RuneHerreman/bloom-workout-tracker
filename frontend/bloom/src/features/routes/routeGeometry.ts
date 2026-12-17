import type { RoutePolylineData } from "./api.ts";

/** [latitude, longitude] in degrees. */
export type LatLon = readonly [number, number];

export interface Bounds { south: number; west: number; north: number; east: number }

/** A route ready to draw and hit-test: positions flattened to [lat0, lon0, lat1, lon1, ...]. */
export interface ExplorerRoute {
    /** One per track: a workout has a route per exercise with a file. */
    id: string;
    workoutId: string;
    exercise: number;
    startedAt: string;
    sport: string;
    distanceKm: number;
    /** Flat lat/lon pairs (Float64Array: 300 routes x 200 points stays well under a megabyte). */
    coords: Float64Array;
    bounds: Bounds;
}

/** Decodes a Google encoded polyline (precision 5) into a flat lat/lon array. */
export function decodePolyline(encoded: string): Float64Array {
    const out: number[] = [];
    let index = 0, lat = 0, lon = 0;
    while (index < encoded.length) {
        for (let axis = 0; axis < 2; axis++) {
            let shift = 0, result = 0, byte: number;
            do {
                byte = encoded.charCodeAt(index++) - 63;
                result |= (byte & 0x1f) << shift;
                shift += 5;
            } while (byte >= 0x20 && index < encoded.length);
            const delta = result & 1 ? ~(result >> 1) : result >> 1;
            if (axis === 0) lat += delta; else lon += delta;
        }
        out.push(lat / 1e5, lon / 1e5);
    }
    return Float64Array.from(out);
}

/** Encodes the other way; the tests and the e2e seeding build tracks with it. */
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

export function boundsOf(coords: Float64Array): Bounds {
    let south = 90, north = -90, west = 180, east = -180;
    for (let i = 0; i < coords.length; i += 2) {
        const lat = coords[i], lon = coords[i + 1];
        if (lat < south) south = lat;
        if (lat > north) north = lat;
        if (lon < west) west = lon;
        if (lon > east) east = lon;
    }
    return { south, west, north, east };
}

export function mergeBounds(list: readonly Bounds[]): Bounds | null {
    if (!list.length) return null;
    return list.reduce((a, b) => ({
        south: Math.min(a.south, b.south), west: Math.min(a.west, b.west),
        north: Math.max(a.north, b.north), east: Math.max(a.east, b.east),
    }));
}

export function toExplorerRoute(r: RoutePolylineData): ExplorerRoute | null {
    const coords = decodePolyline(r.polyline);
    if (coords.length < 4) return null;
    return {
        id: `${r.workoutId}:${r.exerciseOrder}`,
        workoutId: r.workoutId,
        exercise: Number(r.exerciseOrder),
        startedAt: r.startedAt,
        sport: r.sport,
        distanceKm: Number(r.distanceM) / 1000,
        coords,
        bounds: boundsOf(coords),
    };
}

export function decodeRoutes(data: readonly RoutePolylineData[]): ExplorerRoute[] {
    const routes: ExplorerRoute[] = [];
    for (const r of data) {
        const route = toExplorerRoute(r);
        if (route) routes.push(route);
    }
    return routes.sort((a, b) => b.startedAt.localeCompare(a.startedAt));
}

// ── Hit testing ───────────────────────────────────────────────────────────────

const M_PER_DEG = 111_320;

/**
 * Routes passing within `toleranceM` metres of a point. Works in a local flat projection
 * around the point (plenty accurate at a few metres) and skips routes by bounding box first.
 */
export function routesNear(routes: readonly ExplorerRoute[], point: LatLon, toleranceM: number): ExplorerRoute[] {
    const [plat, plon] = point;
    const kx = Math.cos((plat * Math.PI) / 180) * M_PER_DEG;
    const padLat = toleranceM / M_PER_DEG;
    const padLon = toleranceM / Math.max(kx, 1);
    const hits: ExplorerRoute[] = [];
    for (const route of routes) {
        const b = route.bounds;
        if (plat < b.south - padLat || plat > b.north + padLat || plon < b.west - padLon || plon > b.east + padLon) continue;
        const c = route.coords;
        let hit = false;
        for (let i = 0; i + 3 < c.length && !hit; i += 2) {
            hit = distToSegmentM(plat, plon, c[i], c[i + 1], c[i + 2], c[i + 3], kx) <= toleranceM;
        }
        if (hit) hits.push(route);
    }
    return hits;
}

function distToSegmentM(plat: number, plon: number, alat: number, alon: number, blat: number, blon: number, kx: number): number {
    const ax = (alon - plon) * kx, ay = (alat - plat) * M_PER_DEG;
    const bx = (blon - plon) * kx, by = (blat - plat) * M_PER_DEG;
    const dx = bx - ax, dy = by - ay;
    const len2 = dx * dx + dy * dy;
    const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2));
    return Math.hypot(ax + t * dx, ay + t * dy);
}

// ── Tiles and areas ───────────────────────────────────────────────────────────

/** Zoom 14 tiles are about 1.2 km wide at 50 degrees north: a neighbourhood. */
export const TILE_ZOOM = 14;

function tileXY(lat: number, lon: number, zoom: number): [number, number] {
    const n = 2 ** zoom;
    const x = Math.floor(((lon + 180) / 360) * n);
    const latRad = (lat * Math.PI) / 180;
    const y = Math.floor(((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n);
    return [x, y];
}

/** Distinct map tiles any of the routes touch, walking along each segment so long straights don't skip tiles. */
export function uniqueTiles(routes: readonly ExplorerRoute[], zoom = TILE_ZOOM): number {
    const seen = new Set<number>();
    const n = 2 ** zoom;
    const mark = (lat: number, lon: number) => {
        const [x, y] = tileXY(lat, lon, zoom);
        seen.add(y * n + x);
    };
    const stepDeg = 360 / n / 2; // half a tile
    for (const route of routes) {
        const c = route.coords;
        mark(c[0], c[1]);
        for (let i = 0; i + 3 < c.length; i += 2) {
            const dlat = c[i + 2] - c[i], dlon = c[i + 3] - c[i + 1];
            const steps = Math.min(200, Math.ceil(Math.max(Math.abs(dlat), Math.abs(dlon)) / stepDeg));
            for (let s = 1; s <= steps; s++) mark(c[i] + (dlat * s) / steps, c[i + 1] + (dlon * s) / steps);
        }
    }
    return seen.size;
}

export interface RouteArea {
    id: number;
    count: number;
    bounds: Bounds;
}

const AREA_RADIUS_M = 15_000;

/** Greedy clustering of where activities start: the places you actually go from, busiest first. */
export function routeAreas(routes: readonly ExplorerRoute[], max = 5): RouteArea[] {
    const clusters: { lat: number; lon: number; routes: ExplorerRoute[] }[] = [];
    for (const r of routes) {
        const lat = r.coords[0], lon = r.coords[1];
        const kx = Math.cos((lat * Math.PI) / 180) * M_PER_DEG;
        const home = clusters.find(c => Math.hypot((c.lon - lon) * kx, (c.lat - lat) * M_PER_DEG) <= AREA_RADIUS_M);
        if (home) {
            home.routes.push(r);
            const k = home.routes.length;
            home.lat += (lat - home.lat) / k;
            home.lon += (lon - home.lon) / k;
        } else clusters.push({ lat, lon, routes: [r] });
    }
    return clusters
        .sort((a, b) => b.routes.length - a.routes.length)
        .slice(0, max)
        .map((c, i) => ({ id: i + 1, count: c.routes.length, bounds: mergeBounds(c.routes.map(r => r.bounds))! }));
}

// ── Formatting ────────────────────────────────────────────────────────────────

/** "5:32 /km" or null when there is no duration. */
export function formatPace(minutes: number | null, km: number): string | null {
    if (!minutes || km < 0.2) return null;
    const perKm = minutes / km;
    let m = Math.floor(perKm), s = Math.round((perKm - m) * 60);
    if (s === 60) { m += 1; s = 0; }
    return `${m}:${String(s).padStart(2, "0")} /km`;
}

export function formatKm(km: number): string {
    return km >= 100 ? `${Math.round(km)} km` : km >= 1 ? `${km.toFixed(1)} km` : `${Math.round(km * 1000)} m`;
}
