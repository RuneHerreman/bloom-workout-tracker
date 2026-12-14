import type { LoggedWorkout } from "../logbook/api.ts";
import { toMinutes } from "../insights/analysis.ts";
import type { ExplorerRoute } from "./routeGeometry.ts";

/** What the logbook knows about an activity that the route data doesn't. */
export interface ActivityMeta {
    name: string;
    gear: string[];
    /** Time spent on the cardio sets; null when none was logged. */
    minutes: number | null;
}

export type ActivityMetaById = ReadonlyMap<string, ActivityMeta>;

/** Gear, name and duration per workout id (the route id is the workout id). */
export function activityMeta(logs: readonly LoggedWorkout[]): Map<string, ActivityMeta> {
    const out = new Map<string, ActivityMeta>();
    for (const log of logs) {
        const gear = new Set<string>();
        let minutes = 0;
        for (const ex of log.exercises) {
            const cardio = ex.sets.filter(s => s.type === "Cardio" || s.distance != null);
            if (!cardio.length && !ex.gpxData && !ex.hasRoute) continue;
            for (const g of ex.gear ?? []) gear.add(g);
            for (const s of cardio) minutes += toMinutes(s.duration);
        }
        out.set(log.id, { name: log.name, gear: [...gear].sort((a, b) => a.localeCompare(b)), minutes: minutes > 0 ? minutes : null });
    }
    return out;
}

export interface RouteFilters {
    /** Sport name as the server reports it; "" = every sport. */
    sport: string;
    /** "all", "12m", a four-digit year, or "custom" (uses from/to). */
    period: string;
    from: string;
    to: string;
    gear: string;
    minKm: string;
    maxKm: string;
}

export const NO_FILTERS: RouteFilters = { sport: "", period: "all", from: "", to: "", gear: "", minKm: "", maxKm: "" };

export function isFiltered(f: RouteFilters): boolean {
    return (Object.keys(NO_FILTERS) as (keyof RouteFilters)[]).some(k => f[k] !== NO_FILTERS[k]);
}

const DAY = 86_400_000;

function dayStart(iso: string): number {
    return new Date(`${iso}T00:00:00`).getTime();
}

/** [from, to) in ms for the period, or null for no limit. `now` is injectable for tests. */
export function periodWindow(f: RouteFilters, now = new Date()): { from: number; to: number } | null {
    if (f.period === "12m") return { from: now.getTime() - 365 * DAY, to: Infinity };
    if (/^\d{4}$/.test(f.period)) {
        const y = Number(f.period);
        return { from: new Date(y, 0, 1).getTime(), to: new Date(y + 1, 0, 1).getTime() };
    }
    if (f.period === "custom") {
        const from = f.from ? dayStart(f.from) : -Infinity;
        const to = f.to ? dayStart(f.to) + DAY : Infinity;
        return { from, to };
    }
    return null;
}

export function applyFilters(routes: readonly ExplorerRoute[], f: RouteFilters, meta: ActivityMetaById, now = new Date()): ExplorerRoute[] {
    const window = periodWindow(f, now);
    const minKm = f.minKm === "" ? null : Number(f.minKm);
    const maxKm = f.maxKm === "" ? null : Number(f.maxKm);
    const sport = f.sport.toLowerCase();
    return routes.filter(r => {
        if (sport && r.sport.toLowerCase() !== sport) return false;
        if (window) {
            const t = new Date(r.startedAt).getTime();
            if (t < window.from || t >= window.to) return false;
        }
        if (minKm !== null && !Number.isNaN(minKm) && r.distanceKm < minKm) return false;
        if (maxKm !== null && !Number.isNaN(maxKm) && r.distanceKm > maxKm) return false;
        if (f.gear && !meta.get(r.workoutId)?.gear.includes(f.gear)) return false;
        return true;
    });
}

export interface FilterOptions {
    sports: string[];
    years: number[];
    gear: string[];
}

/** What can be chosen: only values that exist in the data. */
export function filterOptions(routes: readonly ExplorerRoute[], meta: ActivityMetaById): FilterOptions {
    const sports = new Map<string, string>();
    const years = new Set<number>();
    const gear = new Set<string>();
    for (const r of routes) {
        if (!sports.has(r.sport.toLowerCase())) sports.set(r.sport.toLowerCase(), r.sport);
        years.add(new Date(r.startedAt).getFullYear());
        for (const g of meta.get(r.workoutId)?.gear ?? []) gear.add(g);
    }
    return {
        sports: [...sports.values()].sort((a, b) => a.localeCompare(b)),
        years: [...years].sort((a, b) => b - a),
        gear: [...gear].sort((a, b) => a.localeCompare(b)),
    };
}
