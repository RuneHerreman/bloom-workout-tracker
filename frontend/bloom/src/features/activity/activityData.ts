// Pure maths behind the activity page: streams from the API, smoothing, pace, splits.
// Everything is columnar and index-aligned: index i is the same moment in every stream, so one
// cursor index drives the charts and the map.

import { normalizeZones, type HeartRateZones } from "../zones/zones.ts";

export type Series = (number | null)[];

/** The weather in the hour the activity started (#94), at its start to about 10 km. */
export interface Weather {
    temperatureC: number;
    apparentTemperatureC: number;
    humidityPct: number;
    windSpeedMps: number;
    /** Where the wind comes from, in degrees from north. */
    windFromDeg: number;
    precipitationMm: number;
}

export interface Streams {
    workoutId: string;
    /** Which exercise of the workout this route belongs to (each exercise with a file has its own); undefined: the first. */
    exercise?: number;
    sport: string;
    startedAt: string;
    stats: {
        distanceM: number;
        elapsedSeconds: number | null;
        movingSeconds: number | null;
        elevationGainM: number | null;
        elevationLossM: number | null;
        avgHr: number | null;
        maxHr: number | null;
        avgCadence: number | null;
        avgPowerW: number | null;
    };
    count: number;
    distanceM: number[];
    timeS: number[] | null;
    /** With `lon`: empty for an activity without GPS. */
    lat: number[];
    lon: number[];
    eleM: Series | null;
    hr: Series | null;
    cadence: Series | null;
    powerW: Series | null;
    speedMps: Series | null;
    /** The simplified line; null without GPS. */
    polyline?: string | null;
    /** The user's heart-rate zones (#51): automatic unless they set their own. */
    zones?: HeartRateZones | null;
    /** Moving seconds in each of the five zones, adding up to the moving time; null without heart rate or clock. */
    zoneSeconds?: number[] | null;
    /** Where `hr` came from when it is borrowed rather than the file's own ("GoogleHealth"); null when it is the activity's own. */
    hrSource?: "GoogleHealth" | null;
    /** True where the activity's own heart rate was filled in from the watch; null when nothing was. */
    hrFilled?: boolean[] | null;
    /** The activity's own heart rate has (or had, before filling) gaps, so filling can be switched for it. */
    hrHasGaps?: boolean;
    /** This activity's choice for filling gaps; null follows the setting. */
    hrGapFill?: boolean | null;
    /** Null indoors, without a clock, or until the server has fetched it. */
    weather?: Weather | null;
}

type Num = number | string;
const num = (v: Num): number => Number(v);
const numOrNull = (v: Num | null | undefined): number | null => (v == null ? null : Number(v));
const series = (a: readonly (Num | null)[] | null): Series | null => (a ? a.map(numOrNull) : null);

interface StreamsWire {
    workoutId: string;
    sport: string;
    startedAt: string;
    stats: { [K in keyof Streams["stats"]]: Num | null };
    count: Num;
    distanceM: readonly Num[];
    timeS: readonly (Num | null)[] | null;
    lat: readonly Num[];
    lon: readonly Num[];
    eleM: readonly (Num | null)[] | null;
    hr: readonly (Num | null)[] | null;
    cadence: readonly (Num | null)[] | null;
    powerW: readonly (Num | null)[] | null;
    speedMps: readonly (Num | null)[] | null;
    polyline?: string | null;
    zones?: Parameters<typeof normalizeZones>[0];
    zoneSeconds?: readonly Num[] | null;
    hrSource?: string | null;
    hrFilled?: readonly boolean[] | null;
    hrHasGaps?: boolean;
    hrGapFill?: boolean | null;
    weather?: { [K in keyof Weather]: Num } | null;
}

export function normalizeStreams(o: StreamsWire): Streams {
    const s = o.stats;
    // A gap in the clock would break the x axis; carry the last known time forward.
    let timeS: number[] | null = null;
    if (o.timeS && o.timeS.some(t => t != null)) {
        let last = 0;
        timeS = o.timeS.map(t => (last = t == null ? last : Number(t)));
    }
    return {
        workoutId: o.workoutId,
        weather: o.weather ? {
            temperatureC: num(o.weather.temperatureC), apparentTemperatureC: num(o.weather.apparentTemperatureC),
            humidityPct: num(o.weather.humidityPct), windSpeedMps: num(o.weather.windSpeedMps),
            windFromDeg: num(o.weather.windFromDeg), precipitationMm: num(o.weather.precipitationMm),
        } : null,
        sport: o.sport,
        startedAt: o.startedAt,
        stats: {
            distanceM: num(s.distanceM ?? 0),
            elapsedSeconds: numOrNull(s.elapsedSeconds),
            movingSeconds: numOrNull(s.movingSeconds),
            elevationGainM: numOrNull(s.elevationGainM),
            elevationLossM: numOrNull(s.elevationLossM),
            avgHr: numOrNull(s.avgHr),
            maxHr: numOrNull(s.maxHr),
            avgCadence: numOrNull(s.avgCadence),
            avgPowerW: numOrNull(s.avgPowerW),
        },
        count: num(o.count),
        distanceM: o.distanceM.map(num),
        timeS,
        lat: o.lat.map(num),
        lon: o.lon.map(num),
        eleM: series(o.eleM),
        hr: series(o.hr),
        cadence: series(o.cadence),
        powerW: series(o.powerW),
        speedMps: series(o.speedMps),
        polyline: o.polyline ?? null,
        zones: normalizeZones(o.zones),
        zoneSeconds: o.zoneSeconds ? o.zoneSeconds.map(num) : null,
        hrSource: o.hrSource === "GoogleHealth" ? "GoogleHealth" : null,
        hrFilled: o.hrFilled ? [...o.hrFilled] : null,
        hrHasGaps: o.hrHasGaps ?? false,
        hrGapFill: o.hrGapFill ?? null,
    };
}

export const hasGps = (s: Pick<Streams, "lat">) => s.lat.length > 0;
/** Indoors without a speed sensor nothing says how far it was: only the clock. */
export const hasDistance = (s: Pick<Streams, "stats">) => s.stats.distanceM > 0;

/** A stream is worth a chart when it has at least two readings. */
export function hasValues(s: Series | null): s is Series {
    return !!s && s.filter(v => v != null).length >= 2;
}

/** Cycling-like sports read in km/h; everything else in min/km. */
export function isSpeedSport(sport: string): boolean {
    return /ride|cycl|bike|ebike|velo/i.test(sport);
}

/** Moving average that skips gaps; `radius` samples each side. */
export function smooth(values: Series, radius: number): Series {
    return values.map((v, i) => {
        if (v == null) return null;
        let sum = 0, n = 0;
        for (let j = Math.max(0, i - radius); j <= Math.min(values.length - 1, i + radius); j++) {
            const w = values[j];
            if (w != null) { sum += w; n++; }
        }
        return n ? sum / n : null;
    });
}

/** Speed in m/s per sample: the recorded one, or derived from distance over time. Null where standing still. */
export function speedSeries(s: Streams): Series | null {
    let raw: Series | null = s.speedMps;
    if (!hasValues(raw)) {
        const t = s.timeS;
        if (!t) return null;
        raw = s.distanceM.map((_, i) => {
            const a = Math.max(0, i - 1), b = Math.min(s.count - 1, i + 1);
            const dt = t[b] - t[a];
            return dt > 0 ? (s.distanceM[b] - s.distanceM[a]) / dt : null;
        });
    }
    const radius = Math.max(2, Math.round(s.count / 60));
    return smooth(raw.map(v => (v != null && v >= 0.3 ? v : null)), radius);
}

/** The activity's one average speed: distance over moving time. Averaging the samples instead reads too fast: they are evenly spaced by distance, not time. */
export function averageSpeedMps(s: Streams): number | null {
    const seconds = s.stats.movingSeconds ?? s.stats.elapsedSeconds;
    return seconds && s.stats.distanceM > 0 ? s.stats.distanceM / seconds : null;
}

/** A single reading can be a GPS jump, so the top speed has to be held this long. */
export const MAX_SPEED_WINDOW_S = 10;
/** Faster than this between two samples is a glitch, on foot and otherwise (as in the server's BestEffortCalculator). */
const GLITCH_FOOT_MPS = 12, GLITCH_MPS = 30;
const isFootSport = (sport: string) => !isSpeedSport(sport) && /run|jog|walk|hik/i.test(sport);

/** Top speed: the fastest `windowS` seconds, from distance over time (not the smoothed line). No window with a glitch in it counts. */
export function maxSpeedMps(s: Streams, windowS = MAX_SPEED_WINDOW_S): number | null {
    const t = s.timeS, d = s.distanceM;
    if (!t) return null;
    const limit = isFootSport(s.sport) ? GLITCH_FOOT_MPS : GLITCH_MPS;
    const glitch = (i: number) => d[i] - d[i - 1] > limit * (t[i] - t[i - 1]);
    let best: number | null = null;
    /** The distance covered at a time that falls in the segment ending at sample `j`. */
    const distanceAt = (j: number, time: number) => d[j - 1] + ((d[j] - d[j - 1]) * (time - t[j - 1])) / (t[j] - t[j - 1]);
    const consider = (metres: number) => { if (metres > 0) best = Math.max(best ?? 0, metres / windowS); };

    for (let from = 0; from < s.count - 1;) {
        // A clean stretch: samples from..to without a glitch between them.
        let to = from;
        while (to < s.count - 1 && !glitch(to + 1)) to++;
        // The fastest window always starts or ends on a sample, so trying those finds it exactly.
        for (let i = from, ahead = from + 1, behind = from + 1; i <= to; i++) {
            while (ahead <= to && t[ahead] < t[i] + windowS) ahead++;
            if (ahead <= to) consider(distanceAt(ahead, t[i] + windowS) - d[i]);
            if (t[i] - windowS >= t[from]) {
                while (t[behind] < t[i] - windowS || t[behind] === t[behind - 1]) behind++;
                consider(d[i] - distanceAt(behind, t[i] - windowS));
            }
        }
        from = to + 1;
    }
    return best;
}

/** m/s → min/km. */
export const paceMinKm = (mps: number) => 1000 / mps / 60;
/** m/s → km/h. */
export const speedKmh = (mps: number) => mps * 3.6;

/** Index of the entry in a sorted array closest to x. */
export function nearestIndex(xs: readonly number[], x: number): number {
    let lo = 0, hi = xs.length - 1;
    while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (xs[mid] < x) lo = mid + 1; else hi = mid;
    }
    return lo > 0 && Math.abs(xs[lo - 1] - x) <= Math.abs(xs[lo] - x) ? lo - 1 : lo;
}

/** Index of the point closest to a coordinate (for hovering the map). */
export function nearestPointIndex(lat: readonly number[], lon: readonly number[], la: number, lo: number): number {
    const k = Math.cos((la * Math.PI) / 180);
    let best = 0, bestD = Infinity;
    for (let i = 0; i < lat.length; i++) {
        const d = (lat[i] - la) ** 2 + ((lon[i] - lo) * k) ** 2;
        if (d < bestD) { bestD = d; best = i; }
    }
    return best;
}

/** Linear interpolation of ys at x along sorted xs. */
export function interpolate(xs: readonly number[], ys: readonly number[], x: number): number {
    const i = nearestIndex(xs, x);
    const j = xs[i] <= x ? Math.min(i + 1, xs.length - 1) : Math.max(i - 1, 0);
    const [a, b] = i < j ? [i, j] : [j, i];
    const span = xs[b] - xs[a];
    return span <= 0 ? ys[a] : ys[a] + ((ys[b] - ys[a]) * (x - xs[a])) / span;
}

export interface Split {
    /** 1-based label; the last one may be a partial kilometre. */
    km: number;
    distanceM: number;
    seconds: number;
    /** Sample range of this split, for later range selection (#50). */
    startIdx: number;
    endIdx: number;
    avgSpeedMps: number;
    avgHr: number | null;
    /** Net elevation change over the split. */
    eleDeltaM: number | null;
}

/** Per-kilometre splits. Needs the clock; without it there is nothing to divide. */
export function computeSplits(s: Streams, lengthM = 1000): Split[] {
    const t = s.timeS;
    if (!t || s.count < 2) return [];
    const total = s.distanceM[s.count - 1];
    const out: Split[] = [];
    for (let k = 0; k * lengthM < total; k++) {
        const b0 = k * lengthM, b1 = Math.min((k + 1) * lengthM, total);
        if (b1 - b0 < 100) break;
        const seconds = interpolate(s.distanceM, t, b1) - interpolate(s.distanceM, t, b0);
        if (seconds <= 0) continue;
        const i0 = nearestIndex(s.distanceM, b0), i1 = nearestIndex(s.distanceM, b1);
        const hrs = s.hr ? s.hr.slice(i0, i1 + 1).filter((v): v is number => v != null) : [];
        const e0 = s.eleM?.[i0] ?? null, e1 = s.eleM?.[i1] ?? null;
        out.push({
            km: k + 1,
            distanceM: b1 - b0,
            seconds,
            startIdx: i0,
            endIdx: i1,
            avgSpeedMps: (b1 - b0) / seconds,
            avgHr: hrs.length ? hrs.reduce((a, b) => a + b, 0) / hrs.length : null,
            eleDeltaM: e0 != null && e1 != null ? e1 - e0 : null,
        });
    }
    return out;
}

export function formatClock(seconds: number): string {
    const s = Math.round(seconds);
    const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
    const pad = (n: number) => String(n).padStart(2, "0");
    return h > 0 ? `${h}:${pad(m)}:${pad(sec)}` : `${m}:${pad(sec)}`;
}

/** 5.5 → "5:30". */
export function formatPaceMinKm(min: number): string {
    if (!isFinite(min) || min <= 0 || min > 60) return "–";
    let m = Math.floor(min), sec = Math.round((min - m) * 60);
    if (sec === 60) { m++; sec = 0; }
    return `${m}:${String(sec).padStart(2, "0")}`;
}

export function formatKm(m: number): string {
    return (m / 1000).toFixed(m >= 100_000 ? 0 : 2);
}
