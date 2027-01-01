import { climb, type HeightAt } from "../../utils/climb.ts";

export interface GpxTrackPoint {
    lat: number;
    lon: number;
    distanceKm: number;
    elapsedMs?: number;
    ele?: number;
    hr?: number;
    cad?: number;
    speedKph?: number;
    power?: number;
    atemp?: number;
    grade?: number;
}

/**
 * A FIT file as the browser keeps it. It is binary, so unlike GPX and TCX (their text) it stays packed, the way the server stores it;
 * the server reads it, and says what is in it (`trackFile.ts`).
 */
export const FIT_PREFIX = "FIT:";
export const isFit = (file: string | null | undefined): file is string => !!file?.startsWith(FIT_PREFIX);

export interface GpxStats {
    distanceKm: number;
    elevationGainM: number;
    durationMs: number;
}

function haversineM(lat1: number, lon1: number, lat2: number, lon2: number): number {
    const R = 6371000;
    const toRad = (d: number) => (d * Math.PI) / 180;
    const dLat = toRad(lat2 - lat1);
    const dLon = toRad(lon2 - lon1);
    const a =
        Math.sin(dLat / 2) ** 2 +
        Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function isTcx(doc: Document): boolean {
    return doc.documentElement.tagName === "TrainingCenterDatabase";
}

function parseTcxStats(doc: Document): GpxStats | null {
    const points = Array.from(doc.getElementsByTagName("Trackpoint"));
    if (points.length < 2) return null;

    let distanceM = 0;
    const heights: HeightAt[] = [];
    let prevLat: number | null = null, prevLon: number | null = null;

    for (const pt of points) {
        const lat = parseFloat(pt.getElementsByTagName("LatitudeDegrees")[0]?.textContent ?? "");
        const lon = parseFloat(pt.getElementsByTagName("LongitudeDegrees")[0]?.textContent ?? "");
        const ele = parseFloat(pt.getElementsByTagName("AltitudeMeters")[0]?.textContent ?? "");
        if (prevLat !== null && prevLon !== null && !isNaN(lat) && !isNaN(lon))
            distanceM += haversineM(prevLat, prevLon, lat, lon);
        if (!isNaN(ele)) heights.push({ distanceM, eleM: ele });
        if (!isNaN(lat)) prevLat = lat;
        if (!isNaN(lon)) prevLon = lon;
    }

    const firstTime = points[0].getElementsByTagName("Time")[0]?.textContent;
    const lastTime  = points[points.length - 1].getElementsByTagName("Time")[0]?.textContent;
    const durationMs = firstTime && lastTime
        ? new Date(lastTime).getTime() - new Date(firstTime).getTime() : 0;

    return { distanceKm: distanceM / 1000, elevationGainM: climb(heights).gainM, durationMs };
}

function parseTcxTrackPointsFromDoc(doc: Document): GpxTrackPoint[] {
    const rawPts = Array.from(doc.getElementsByTagName("Trackpoint"));
    const points: GpxTrackPoint[] = [];
    let cumDist = 0;
    let firstTimeMs: number | null = null;
    let prev: { lat: number; lon: number; ele: number | undefined; timeMs: number | null } | null = null;

    for (const pt of rawPts) {
        const lat = parseFloat(pt.getElementsByTagName("LatitudeDegrees")[0]?.textContent ?? "");
        const lon = parseFloat(pt.getElementsByTagName("LongitudeDegrees")[0]?.textContent ?? "");
        if (isNaN(lat) || isNaN(lon)) continue;

        const timeText = pt.getElementsByTagName("Time")[0]?.textContent;
        const timeMs   = timeText ? new Date(timeText).getTime() : null;
        if (timeMs !== null && firstTimeMs === null) firstTimeMs = timeMs;

        const eleRaw = pt.getElementsByTagName("AltitudeMeters")[0]?.textContent;
        const ele    = eleRaw != null ? parseFloat(eleRaw) : undefined;

        let segDistKm = 0;
        if (prev) { segDistKm = haversineM(prev.lat, prev.lon, lat, lon) / 1000; cumDist += segDistKm; }

        // TCX speed is m/s in extensions
        const speedMps = parseFloat(pt.getElementsByTagNameNS("*", "Speed")[0]?.textContent ?? "");
        const speedKph = !isNaN(speedMps) ? speedMps * 3.6 : (() => {
            if (prev?.timeMs != null && timeMs != null) {
                const dtH = (timeMs - prev.timeMs) / 3_600_000;
                return dtH > 0 ? segDistKm / dtH : undefined;
            }
            return undefined;
        })();

        let grade: number | undefined;
        if (prev?.ele !== undefined && ele !== undefined && !isNaN(ele) && segDistKm > 0)
            grade = ((ele - prev.ele) / (segDistKm * 1000)) * 100;

        const elapsedMs = firstTimeMs !== null && timeMs !== null ? timeMs - firstTimeMs : undefined;

        const hrVal = parseFloat(pt.getElementsByTagName("HeartRateBpm")[0]?.getElementsByTagName("Value")[0]?.textContent ?? "");
        const cadVal = parseFloat(pt.getElementsByTagName("Cadence")[0]?.textContent ?? "");
        const powerVal = parseFloat(pt.getElementsByTagNameNS("*", "Watts")[0]?.textContent ?? "");

        points.push({
            lat, lon, distanceKm: cumDist,
            ...(elapsedMs !== undefined              ? { elapsedMs }          : {}),
            ...(ele !== undefined && !isNaN(ele)     ? { ele }                : {}),
            ...(speedKph !== undefined               ? { speedKph }           : {}),
            ...(grade !== undefined                  ? { grade }              : {}),
            ...(!isNaN(hrVal)                        ? { hr: hrVal }          : {}),
            ...(!isNaN(cadVal)                       ? { cad: cadVal }        : {}),
            ...(!isNaN(powerVal)                     ? { power: powerVal }    : {}),
        });

        const prevEle: number | undefined = prev == null ? undefined : prev.ele;
        prev = { lat, lon, ele: ele !== undefined && !isNaN(ele) ? ele : prevEle, timeMs };
    }

    smooth(points, "speedKph", 5);
    smooth(points, "grade",    15);
    return points;
}

export function parseGpx(xml: string): GpxStats | null {
    try {
        const doc = new DOMParser().parseFromString(xml, "application/xml");
        if (doc.querySelector("parsererror")) return null;
        if (isTcx(doc)) return parseTcxStats(doc);

        const points = Array.from(doc.querySelectorAll("trkpt"));
        if (points.length < 2) return null;

        let distanceM = 0;
        const heights: HeightAt[] = [];
        let prevLat: number | null = null, prevLon: number | null = null;

        for (const pt of points) {
            const lat = parseFloat(pt.getAttribute("lat") ?? "");
            const lon = parseFloat(pt.getAttribute("lon") ?? "");
            const ele = parseFloat(pt.querySelector("ele")?.textContent ?? "");
            if (prevLat !== null && prevLon !== null && !isNaN(lat) && !isNaN(lon))
                distanceM += haversineM(prevLat, prevLon, lat, lon);
            if (!isNaN(ele)) heights.push({ distanceM, eleM: ele });
            if (!isNaN(lat)) prevLat = lat;
            if (!isNaN(lon)) prevLon = lon;
        }

        const firstTime = points[0].querySelector("time")?.textContent;
        const lastTime  = points[points.length - 1].querySelector("time")?.textContent;
        const durationMs = firstTime && lastTime
            ? new Date(lastTime).getTime() - new Date(firstTime).getTime() : 0;

        return { distanceKm: distanceM / 1000, elevationGainM: climb(heights).gainM, durationMs };
    } catch { return null; }
}

function getExt(pt: Element, ...names: string[]): number | undefined {
    for (const name of names) {
        const el = pt.getElementsByTagNameNS("*", name)[0];
        if (el) {
            const v = parseFloat(el.textContent ?? "");
            if (!isNaN(v)) return v;
        }
    }
    return undefined;
}

function smooth(points: GpxTrackPoint[], key: keyof GpxTrackPoint, window: number): void {
    const vals = points.map(p => p[key] as number | undefined);
    for (let i = 0; i < points.length; i++) {
        const lo = Math.max(0, i - window), hi = Math.min(points.length - 1, i + window);
        const slice = vals.slice(lo, hi + 1).filter((v): v is number => v !== undefined);
        if (slice.length > 0)
            (points[i] as unknown as Record<string, unknown>)[key] = slice.reduce((a, b) => a + b, 0) / slice.length;
    }
}

export function parseGpxTrackPoints(xml: string): GpxTrackPoint[] {
    try {
        const doc = new DOMParser().parseFromString(xml, "application/xml");
        if (doc.querySelector("parsererror")) return [];
        if (isTcx(doc)) return parseTcxTrackPointsFromDoc(doc);
        // A planned course is often a route: the same points under another name.
        const track = Array.from(doc.querySelectorAll("trkpt")), rawPts = track.length ? track : Array.from(doc.querySelectorAll("rtept"));
        const points: GpxTrackPoint[] = [];
        let cumDist = 0;
        let firstTimeMs: number | null = null;
        let prev: { lat: number; lon: number; ele: number | undefined; timeMs: number | null } | null = null;

        for (const pt of rawPts) {
            const lat = parseFloat(pt.getAttribute("lat") ?? "");
            const lon = parseFloat(pt.getAttribute("lon") ?? "");
            if (isNaN(lat) || isNaN(lon)) continue;

            const timeText = pt.querySelector("time")?.textContent;
            const timeMs   = timeText ? new Date(timeText).getTime() : null;
            if (timeMs !== null && firstTimeMs === null) firstTimeMs = timeMs;
            const eleRaw   = pt.querySelector("ele")?.textContent;
            const ele      = eleRaw != null ? parseFloat(eleRaw) : undefined;

            let segDistKm = 0;
            if (prev) { segDistKm = haversineM(prev.lat, prev.lon, lat, lon) / 1000; cumDist += segDistKm; }

            let speedKph: number | undefined;
            if (prev?.timeMs != null && timeMs != null) {
                const dtH = (timeMs - prev.timeMs) / 3_600_000;
                if (dtH > 0) speedKph = segDistKm / dtH;
            }

            let grade: number | undefined;
            if (prev?.ele !== undefined && ele !== undefined && !isNaN(ele) && segDistKm > 0)
                grade = ((ele - prev.ele) / (segDistKm * 1000)) * 100;

            const elapsedMs = firstTimeMs !== null && timeMs !== null ? timeMs - firstTimeMs : undefined;

            points.push({
                lat, lon, distanceKm: cumDist,
                ...(elapsedMs !== undefined        ? { elapsedMs }                                           : {}),
                ...(ele !== undefined && !isNaN(ele) ? { ele } : {}),
                ...(speedKph !== undefined          ? { speedKph } : {}),
                ...(grade    !== undefined          ? { grade }    : {}),
                ...(getExt(pt, "hr")               !== undefined ? { hr:    getExt(pt, "hr") }               : {}),
                ...(getExt(pt, "cad")              !== undefined ? { cad:   getExt(pt, "cad") }              : {}),
                ...(getExt(pt, "atemp")            !== undefined ? { atemp: getExt(pt, "atemp") }            : {}),
                ...(getExt(pt, "watt", "power", "PowerInWatts") !== undefined
                    ? { power: getExt(pt, "watt", "power", "PowerInWatts") } : {}),
            });
            const prevEle: number | undefined = prev == null ? undefined : prev.ele;
            prev = { lat, lon, ele: ele !== undefined && !isNaN(ele) ? ele : prevEle, timeMs };
        }

        smooth(points, "speedKph", 5);
        smooth(points, "grade",    15);
        return points;
    } catch { return []; }
}

export function formatDuration(ms: number): string {
    const s = Math.round(ms / 1000);
    const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
    if (h > 0) return `${h}h ${m}m`;
    if (m > 0) return `${m}m ${sec}s`;
    return `${sec}s`;
}

/**
 * Fills a cardio set's empty distance and duration from a GPX track; fields already filled in are kept, except the
 * distance with `trackDistance` (the track measured it, so it wins; the server does the same on save).
 */
export function prefillSetFromGpx<T extends { distance: number | null; distanceUnit: string | null; duration: string | null }>(
    set: T, stats: GpxStats, trackDistance = false,
): T {
    const next = { ...set };
    if ((set.distance == null || trackDistance) && stats.distanceKm > 0) {
        const miles = set.distance != null && set.distanceUnit?.toLowerCase().startsWith("mi");
        next.distance = Math.round((miles ? stats.distanceKm / 1.609344 : stats.distanceKm) * 100) / 100;
        next.distanceUnit = miles ? set.distanceUnit : "km";
    }
    if (!set.duration && stats.durationMs > 0) {
        const total = Math.round(stats.durationMs / 1000);
        const pad = (n: number) => String(n).padStart(2, "0");
        next.duration = `${pad(Math.floor(total / 3600))}:${pad(Math.floor(total / 60) % 60)}:${pad(total % 60)}`;
    }
    return next;
}

/** The reverse, when the file is taken off again: what it filled goes with it, what was typed over it stays. */
export function clearPrefill<T extends { distance: number | null; distanceUnit: string | null; duration: string | null }>(set: T, stats: GpxStats): T {
    const filled = prefillSetFromGpx({ distance: null, distanceUnit: null, duration: null }, stats);
    return {
        ...set,
        distance: set.distance === filled.distance ? null : set.distance,
        duration: set.duration === filled.duration ? null : set.duration,
    };
}
