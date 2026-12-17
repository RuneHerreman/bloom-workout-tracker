// Pure logic for colouring the route by a metric (#49): which metrics an activity has, the value
// behind each sample, the colour scale and the merge of equally coloured samples into few polylines.
// No React, no Leaflet. Colour scales are swappable per metric (see `COLOUR_SCALES`): #51 can replace
// the heart-rate one with the zone colours without touching the map.

import {
    formatPaceMinKm, hasValues, isSpeedSport, nearestIndex, paceMinKm, smooth, speedKmh, speedSeries,
    type Series, type Streams,
} from "./activityData.ts";
import { formatRange, zoneColour, zoneOf, zoneRanges, ZONE_NAMES, type HeartRateZones } from "../zones/zones.ts";
import {t} from "../../i18n/index.ts";

export type RouteMetric = "pace" | "hr" | "elevation" | "grade" | "power";

export interface MetricInfo {
    key: RouteMetric;
    /** Picker label. */
    label: string;
    /** Unit shown next to values and the legend; empty when the value carries it. */
    unit: string;
    /** Value → text ("5:12", "142"). */
    format: (v: number) => string;
    /** The same value in a second unit, shown under it ("12.6 km/h" with a pace). */
    also?: (v: number) => string;
}

export interface ValueRange { min: number; max: number }

export interface ColourScale {
    /** Colour for a value, or null to draw it neutral. Equal strings are merged into one polyline. */
    colourAt: (v: number) => string;
    legend: LegendSpec;
}

export type LegendSpec =
    | { kind: "ramp"; stops: string[] }
    | { kind: "bands"; bands: { colour: string; label: string }[] };

export type ScaleFactory = (range: ValueRange, dark: boolean, zones?: HeartRateZones | null) => ColourScale;

/** Sequential ramps built from the app's tokens (primary green → amber → accent orange → red). */
const RAMP_LIGHT = ["#2b8257", "#8ab04f", "#e0b534", "#E9762B", "#b3261e"];
const RAMP_DARK = ["#4cc28a", "#a6cf62", "#e8c85a", "#ef8a4a", "#ff6b5e"];
/** Samples without a value. */
const NEUTRAL_LIGHT = "#9a9185";
const NEUTRAL_DARK = "#7a7a7a";

const STEPS = 24;

function hexToRgb(hex: string): [number, number, number] {
    const n = parseInt(hex.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

const toHex = (rgb: number[]) => "#" + rgb.map(c => Math.round(c).toString(16).padStart(2, "0")).join("");

/** Colour at position t (0..1) along a list of stops, interpolated in sRGB. */
export function rampColour(stops: readonly string[], thing: number): string {
    const x = Math.min(1, Math.max(0, Number.isFinite(thing) ? thing : 0)) * (stops.length - 1);
    const i = Math.min(stops.length - 2, Math.floor(x));
    const f = x - i;
    const a = hexToRgb(stops[i]), b = hexToRgb(stops[i + 1]);
    return toHex(a.map((c, k) => c + (b[k] - c) * f));
}

/** Position 0..1 of a value in a range, snapped to STEPS levels so neighbouring samples share a colour. */
export function normalise(v: number, range: ValueRange): number {
    const span = range.max - range.min;
    if (span <= 0) return 0.5;
    const thing = Math.min(1, Math.max(0, (v - range.min) / span));
    return Math.round(thing * (STEPS - 1)) / (STEPS - 1);
}

/** The default scale: the sequential ramp, low → high. */
export const sequentialScale: ScaleFactory = (range, dark) => {
    const stops = dark ? RAMP_DARK : RAMP_LIGHT;
    const legend: LegendSpec = { kind: "ramp", stops: Array.from({ length: 7 }, (_, i) => rampColour(stops, i / 6)) };
    return { colourAt: v => rampColour(stops, normalise(v, range)), legend };
};

/** Heart rate in the user's zone colours, with a band legend; the sequential ramp while no zones are set. */
export const heartRateScale: ScaleFactory = (range, dark, zones) => {
    if (!zones) return sequentialScale(range, dark);
    const bounds = zones.upperBounds;
    return {
        colourAt: v => zoneColour(zoneOf(bounds, v), dark),
        legend: {
            kind: "bands",
            bands: zoneRanges(bounds).map(r => ({ colour: zoneColour(r.zone, dark), label: `${ZONE_NAMES[r.zone]} ${formatRange(r)}` })),
        },
    };
};

/** Colour scale per metric; each entry can be swapped on its own. */
export const COLOUR_SCALES: Record<RouteMetric, ScaleFactory> = {
    pace: sequentialScale,
    hr: heartRateScale,
    elevation: sequentialScale,
    grade: sequentialScale,
    power: sequentialScale,
};

export const neutralColour = (dark: boolean) => (dark ? NEUTRAL_DARK : NEUTRAL_LIGHT);

// ── Metrics ────────────────────────────────────────────────────────────────────────

const speedText = (v: number) => speedKmh(v).toFixed(1);

export function metricInfo(key: RouteMetric, sport: string): MetricInfo {
    const ride = isSpeedSport(sport);
    switch (key) {
        case "pace": return ride
            ? { key, label: t("Speed"), unit: "km/h", format: speedText }
            : { key, label: t("Pace"), unit: "/km", format: v => formatPaceMinKm(paceMinKm(v)), also: v => `${speedText(v)} km/h` };
        case "hr": return { key, label: t("Heart rate"), unit: "bpm", format: v => String(Math.round(v)) };
        case "elevation": return { key, label: t("Elevation"), unit: "m", format: v => String(Math.round(v)) };
        case "grade": return { key, label: t("Grade"), unit: "%", format: v => v.toFixed(1) };
        case "power": return { key, label: t("Power"), unit: "W", format: v => String(Math.round(v)) };
    }
}

export const ROUTE_METRICS: readonly RouteMetric[] = ["pace", "hr", "elevation", "grade", "power"];

/** Grade in percent per sample, from smoothed elevation over a ~30 m window. */
export function gradeSeries(s: Streams): Series | null {
    if (!hasValues(s.eleM)) return null;
    const ele = smooth(s.eleM, Math.max(2, Math.round(s.count / 120)));
    const d = s.distanceM;
    const raw = d.map((here, i) => {
        // ~30 m window, but never narrower than the neighbouring samples.
        const a = Math.min(nearestIndex(d, here - 15), Math.max(0, i - 1));
        const b = Math.max(nearestIndex(d, here + 15), Math.min(d.length - 1, i + 1));
        const ea = ele[a], eb = ele[b], run = d[b] - d[a];
        if (ea == null || eb == null || run < 10) return null;
        return Math.max(-30, Math.min(30, ((eb - ea) / run) * 100));
    });
    return smooth(raw, 1);
}

/** The value behind each sample for a metric, or null when the activity doesn't have it. Pace is carried as speed (m/s). */
export function metricValues(s: Streams, key: RouteMetric): Series | null {
    let v: Series | null;
    switch (key) {
        case "pace": v = speedSeries(s); break;
        case "hr": v = s.hr; break;
        case "elevation": v = s.eleM; break;
        case "grade": v = gradeSeries(s); break;
        case "power": v = s.powerW; break;
    }
    return hasValues(v) ? v : null;
}

/** Metrics the activity can be coloured by. */
export function availableMetrics(s: Streams): Set<RouteMetric> {
    return new Set(ROUTE_METRICS.filter(k => metricValues(s, k) != null));
}

/** The metric to start with: pace, else the first one with data. */
export function defaultMetric(available: ReadonlySet<RouteMetric>): RouteMetric | null {
    return ROUTE_METRICS.find(k => available.has(k)) ?? null;
}

/** Range of a series without the extremes (a GPS spike shouldn't flatten the scale). Grade is centred on 0. */
export function valueRange(values: Series, key: RouteMetric): ValueRange {
    const xs = values.filter((v): v is number => v != null).sort((a, b) => a - b);
    if (!xs.length) return { min: 0, max: 1 };
    const at = (p: number) => xs[Math.min(xs.length - 1, Math.max(0, Math.round(p * (xs.length - 1))))];
    let min: number, max: number;
    if (key === "elevation") { min = xs[0]; max = xs[xs.length - 1]; }
    else { min = at(0.05); max = at(0.95); }
    if (key === "grade") { const m = Math.max(Math.abs(min), Math.abs(max), 1); min = -m; max = m; }
    if (max - min < 1e-9) { min -= 0.5; max += 0.5; }
    return { min, max };
}

// ── Segments ───────────────────────────────────────────────────────────────────────

export interface Segment {
    /** First and last sample index (inclusive) of a run in one colour. */
    from: number;
    to: number;
    colour: string;
}

/**
 * Colour each step between two samples and merge neighbours with the same colour, so a route of
 * thousands of samples becomes a few dozen polylines. Runs share their boundary sample: no gaps.
 */
export function buildSegments(values: Series, scale: ColourScale, neutral: string): Segment[] {
    const out: Segment[] = [];
    for (let i = 0; i + 1 < values.length; i++) {
        const a = values[i], b = values[i + 1];
        const v = a != null && b != null ? (a + b) / 2 : (a ?? b);
        const colour = v == null ? neutral : scale.colourAt(v);
        const last = out[out.length - 1];
        if (last && last.colour === colour) last.to = i + 1;
        else out.push({ from: i, to: i + 1, colour });
    }
    return out;
}

/** "5:12 /km", "142 bpm", "3.2 %" for the tooltip. */
export function describeValue(info: MetricInfo, v: number | null | undefined): string {
    if (v == null) return t("no data");
    return info.unit ? `${info.format(v)} ${info.unit}` : info.format(v);
}
