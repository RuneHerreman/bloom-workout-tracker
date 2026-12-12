import type { InboxActivityData } from "./api.ts";

export type InboxRange = "any" | "7" | "30";

export interface InboxFilters {
    sources: string[];
    kinds: string[];
    /** Minutes; null = no bound. */
    minMinutes: number | null;
    maxMinutes: number | null;
    range: InboxRange;
    minKm: number | null;
    overlapsOnly: boolean;
    hasHeartRate: boolean;
}

export const NO_FILTERS: InboxFilters = {
    sources: [], kinds: [], minMinutes: null, maxMinutes: null, range: "any", minKm: null, overlapsOnly: false, hasHeartRate: false,
};

export const KIND_LABELS: Record<string, string> = {
    running: "Running", cycling: "Cycling", walking: "Walking", swimming: "Swimming", strength: "Strength", other: "Other",
};

const SOURCE_LABELS: Record<string, string> = { "google-health": "Google Health", strava: "Strava" };
export const sourceLabel = (source: string) => SOURCE_LABELS[source] ?? source;

const DAY_MS = 86_400_000;

export function matches(a: InboxActivityData, f: InboxFilters, now: number = Date.now()): boolean {
    if (f.sources.length > 0 && !f.sources.includes(a.source)) return false;
    if (f.kinds.length > 0 && !f.kinds.includes(a.category)) return false;
    if (f.minMinutes !== null && a.durationMinutes < f.minMinutes) return false;
    if (f.maxMinutes !== null && a.durationMinutes > f.maxMinutes) return false;
    if (f.range !== "any" && now - new Date(a.startedAt).getTime() > Number(f.range) * DAY_MS) return false;
    if (f.minKm !== null && a.distanceKm < f.minKm) return false;
    if (f.overlapsOnly && a.overlaps.length === 0) return false;
    if (f.hasHeartRate && !a.avgHeartRate) return false;
    return true;
}

/** How many filters are on (a bound counts once). */
export function activeCount(f: InboxFilters): number {
    return [f.sources.length > 0, f.kinds.length > 0, f.minMinutes !== null || f.maxMinutes !== null, f.range !== "any",
        f.minKm !== null, f.overlapsOnly, f.hasHeartRate].filter(Boolean).length;
}

/** The distinct values worth a chip: filters that could not separate anything are not offered. */
export function available(items: InboxActivityData[]) {
    const distinct = (values: string[]) => [...new Set(values)].sort();
    return {
        sources: distinct(items.map(a => a.source)),
        kinds: distinct(items.map(a => a.category)),
        hasDistance: items.some(a => a.distanceKm > 0),
        hasOverlaps: items.some(a => a.overlaps.length > 0),
        hasHeartRate: items.some(a => !!a.avgHeartRate),
    };
}

export function toggle(list: string[], value: string): string[] {
    return list.includes(value) ? list.filter(v => v !== value) : [...list, value];
}
