// The day as an hourly timeline: every hour of your waking range, plus any other hour something was eaten in.

import type { FoodEntryData, NutrientsData } from "./types.ts";
import { sumNutrients } from "./foodMath.ts";

export interface TimelineHour<E extends Pick<FoodEntryData, "loggedAt" | "nutrients">> {
    hour: number;
    entries: E[];
    totals: NutrientsData;
}

/** The local hour (0-23) an entry was eaten in. An entry without a time (an old offline preview) goes at `fallback`. */
export function hourOf(entry: Pick<FoodEntryData, "loggedAt">, fallback = 12): number {
    const at = entry.loggedAt ? new Date(entry.loggedAt) : null;
    return at && !Number.isNaN(at.getTime()) ? at.getHours() : fallback;
}

/**
 * Hours `from` to `to` (inclusive) and any hour outside them with food, in order; each with its entries by time and
 * their totals.
 */
export function timelineHours<E extends Pick<FoodEntryData, "loggedAt" | "nutrients">>(
    entries: readonly E[], from: number, to: number, fallbackHour = 12,
): TimelineHour<E>[] {
    const byHour = new Map<number, E[]>();
    const time = (e: E) => (e.loggedAt ? new Date(e.loggedAt).getTime() : 0) || 0;
    for (const e of [...entries].sort((a, b) => time(a) - time(b))) {
        const h = hourOf(e, fallbackHour);
        byHour.set(h, [...(byHour.get(h) ?? []), e]);
    }
    const hours = new Set<number>(byHour.keys());
    for (let h = from; h <= to; h++) hours.add(h);
    return [...hours].sort((a, b) => a - b).map(hour => {
        const list = byHour.get(hour) ?? [];
        return { hour, entries: list, totals: sumNutrients(list.map(e => e.nutrients)) };
    });
}

/** `date` (yyyy-MM-dd) at `hour`:`minute` local time. */
export function atTime(date: string, hour: number, minute = 0): Date {
    const [y, m, d] = date.split("-").map(Number);
    return new Date(y, m - 1, d, hour, minute);
}

/** Where a new entry goes when no hour was picked: now on today, otherwise noon. */
export function defaultTime(date: string, today: string, now = new Date()): Date {
    return date === today ? atTime(date, now.getHours(), now.getMinutes()) : atTime(date, 12);
}

export const hourLabel = (h: number) => `${String(h).padStart(2, "0")}:00`;
export const clockLabel = (d: Date) => `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;

/** The Monday of the week `date` is in (yyyy-MM-dd). */
export function mondayOf(date: string): string {
    const d = atTime(date, 12);
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
    return isoDate(d);
}

export function isoDate(d: Date): string {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** How far ahead food can be logged (planning meals); the API allows the same. */
export const PLAN_AHEAD_DAYS = 366;
/** The last day food can be logged on. */
export const latestFoodDate = (today: string) => shiftDate(today, PLAN_AHEAD_DAYS);

export function shiftDate(date: string, days: number): string {
    const d = atTime(date, 12);
    d.setDate(d.getDate() + days);
    return isoDate(d);
}
