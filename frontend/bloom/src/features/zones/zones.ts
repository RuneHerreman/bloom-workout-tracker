// Heart-rate zones (#51): the shapes, the bound calculation, the zone colours and the time-in-zone maths.
// Pure logic, no React. The calculation mirrors HeartRateZones.Calculate on the server (zones.test.ts holds the same
// numbers as HeartRateZonesTests.cs); the server stays the authority, it recalculates when no bounds are sent.
//
// Reusing the colours (e.g. #49 colouring a route by heart rate): `zoneColour(zone, dark)` gives the hex for canvas/Leaflet,
// `zoneColourVar(zone)` the CSS variable (--zone-1..5 in shared.css) for anything styled with CSS, and
// `zoneOf(bounds, hr)` the zone (0..4) of a heart rate.

import type { components } from "../../assets/js/data/api.gen.ts";

export type ZoneMethod = "Automatic" | "MaxHr" | "HeartRateReserve" | "Lthr";

/** The methods where you type the figures yourself. */
export type ManualMethod = Exclude<ZoneMethod, "Automatic">;

export interface HeartRateZones {
    method: ZoneMethod;
    maxHr: number | null;
    restingHr: number | null;
    lthr: number | null;
    /** Upper bpm (inclusive) of zones 1 to 4; zone 5 is everything above. */
    upperBounds: number[];
}

export interface HeartRateFigures {
    maxHr: number | null;
    restingHr: number | null;
    lthr: number | null;
}

export const ZONE_COUNT = 5;
export const MIN_HR = 30;
export const MAX_HR = 250;

export const ZONE_NAMES = ["Recovery", "Endurance", "Tempo", "Threshold", "Maximum"] as const;

export const METHODS: { value: ZoneMethod; label: string; hint: string }[] = [
    { value: "Automatic", label: "Automatic", hint: "Bloom works out your max and resting heart rate from your activities, age and resting readings, and keeps the zones current." },
    { value: "MaxHr", label: "% of max heart rate", hint: "Zones from your highest heart rate." },
    { value: "HeartRateReserve", label: "Heart-rate reserve", hint: "Uses max and resting heart rate, so easy zones start higher for fit people." },
    { value: "Lthr", label: "% of threshold (LTHR)", hint: "Zones from your lactate-threshold heart rate, about what you hold for 30 to 60 minutes." },
];

/** Colours per zone, light and dark theme. Keep equal to --zone-1..5 in shared.css (zones.test.ts checks). */
export const ZONE_COLOURS = {
    light: ["#4f8fbf", "#2b8257", "#d4a017", "#E9762B", "#b3261e"],
    dark: ["#7fb8d9", "#4cc28a", "#e8c85a", "#ef8a4a", "#ff6b5e"],
} as const;

/** Hex colour of a zone (0..4) for canvas, SVG attributes and map layers. */
export const zoneColour = (zone: number, dark: boolean): string => (dark ? ZONE_COLOURS.dark : ZONE_COLOURS.light)[clampZone(zone)];

/** CSS value of a zone's colour (follows the light/dark theme by itself). */
export const zoneColourVar = (zone: number): string => `var(--zone-${clampZone(zone) + 1})`;

const clampZone = (zone: number) => Math.min(ZONE_COUNT - 1, Math.max(0, Math.trunc(zone)));

/** Upper edge of zones 1 to 4 as a fraction of max HR, reserve or LTHR. */
const FRACTIONS: Record<ZoneMethod, number[]> = {
    MaxHr: [0.6, 0.7, 0.8, 0.9],
    HeartRateReserve: [0.6, 0.7, 0.8, 0.9],
    Lthr: [0.85, 0.9, 0.95, 1.0],
    Automatic: [0.6, 0.7, 0.8, 0.9],
};

const inRange = (v: number | null): v is number => v != null && Number.isFinite(v) && v >= MIN_HR && v <= MAX_HR;

/** The bounds a method gives for these figures, or null while a figure it needs is missing or implausible. */
export function calculateBounds(method: ZoneMethod, figures: HeartRateFigures): number[] | null {
    const { maxHr, restingHr, lthr } = figures;
    const f = FRACTIONS[method];
    // Automatic: heart-rate reserve when a resting heart rate is known, % of max otherwise (HeartRateZones.Calculate).
    if (method === "Automatic") return calculateBounds(restingHr == null ? "MaxHr" : "HeartRateReserve", figures);
    if (method === "MaxHr") return inRange(maxHr) ? f.map(x => Math.round(maxHr * x)) : null;
    if (method === "Lthr") return inRange(lthr) ? f.map(x => Math.round(lthr * x)) : null;
    if (!inRange(maxHr) || !inRange(restingHr) || restingHr >= maxHr) return null;
    return f.map(x => Math.round(restingHr + (maxHr - restingHr) * x));
}

/** Why edited bounds can't be saved, or null when they are fine. */
export function boundsProblem(bounds: number[]): string | null {
    if (bounds.length !== ZONE_COUNT - 1 || bounds.some(b => !Number.isInteger(b))) return "Every zone needs a whole number of beats per minute.";
    if (bounds[0] < MIN_HR || bounds[bounds.length - 1] > MAX_HR) return `Zone bounds are between ${MIN_HR} and ${MAX_HR} bpm.`;
    if (bounds.some((b, i) => i > 0 && b <= bounds[i - 1])) return "Each zone has to end above the previous one.";
    return null;
}

/** The zone (0..4) a heart rate falls in: the first whose upper bound it does not pass. */
export function zoneOf(bounds: readonly number[], hr: number): number {
    const i = bounds.findIndex(b => hr <= b);
    return i === -1 ? bounds.length : i;
}

export interface ZoneRange {
    zone: number;
    /** Lowest bpm in the zone, null for zone 1. */
    from: number | null;
    /** Highest bpm in the zone, null for zone 5. */
    to: number | null;
}

export function zoneRanges(bounds: readonly number[]): ZoneRange[] {
    return Array.from({ length: bounds.length + 1 }, (_, zone) => ({
        zone,
        from: zone === 0 ? null : bounds[zone - 1] + 1,
        to: zone === bounds.length ? null : bounds[zone],
    }));
}

/** "≤ 114", "115–133", "≥ 172". */
export function formatRange(r: ZoneRange): string {
    if (r.from == null) return `≤ ${r.to}`;
    if (r.to == null) return `≥ ${r.from}`;
    return `${r.from}–${r.to}`;
}

/** Whole-number percentages of the parts that add up to exactly 100 (largest remainder), all 0 when there is nothing. */
export function percentages(parts: readonly number[]): number[] {
    const total = parts.reduce((a, b) => a + b, 0);
    if (total <= 0) return parts.map(() => 0);
    const exact = parts.map(p => (p / total) * 100);
    const out = exact.map(Math.floor);
    let left = 100 - out.reduce((a, b) => a + b, 0);
    const order = exact.map((e, i) => ({ i, rest: e - Math.floor(e) })).sort((a, b) => b.rest - a.rest || a.i - b.i);
    for (const { i } of order) {
        if (left <= 0) break;
        out[i]++;
        left--;
    }
    return out;
}

const numOrNull = (v: number | string | null | undefined) => (v == null ? null : Number(v));

/** The API's zones as the app uses them (numbers arrive as number | string). */
export function normalizeZones(z: components["schemas"]["HeartRateZonesData"] | null | undefined): HeartRateZones | null {
    return z ? {
        method: z.method,
        maxHr: numOrNull(z.maxHr),
        restingHr: numOrNull(z.restingHr),
        lthr: numOrNull(z.lthr),
        upperBounds: z.upperBounds.map(Number),
    } : null;
}
