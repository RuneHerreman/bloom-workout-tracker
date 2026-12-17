import type { SleepSessionData } from "../health/api.ts";
import {t} from "../../i18n/index.ts";

/** One day's sleep (naps are added to the night): minutes per stage, or null when no session reported stages. */
export interface Night {
    /** Local date of waking up (yyyy-MM-dd). */
    date: string;
    asleepMin: number;
    deepMin: number | null;
    remMin: number | null;
    lightMin: number | null;
    awakeMin: number | null;
    /** Minutes after local midnight of the longest session's start and end (0-1439). */
    bedMin: number;
    wakeMin: number;
}

const DAY = 1440;

/** "22:50:00" → 1370. */
export function minutesOfDay(time: string): number {
    const [h, m] = time.split(":").map(Number);
    return h * 60 + m;
}

/** One entry per wake date; stages count as reported only when a session had at least one. */
export function toNights(sessions: SleepSessionData[]): Night[] {
    const byDate = new Map<string, SleepSessionData[]>();
    sessions.forEach(s => byDate.set(s.date, [...(byDate.get(s.date) ?? []), s]));
    return [...byDate].map(([date, list]) => {
        const main = list.reduce((a, b) => (b.asleepMin > a.asleepMin ? b : a));
        const sum = (get: (s: SleepSessionData) => number | null) => {
            const vs = list.map(get).filter((v): v is number => v != null);
            return vs.length ? vs.reduce((a, b) => a + b, 0) : null;
        };
        return {
            date,
            asleepMin: list.reduce((thing, s) => thing + s.asleepMin, 0),
            deepMin: sum(s => s.deepMin), remMin: sum(s => s.remMin), lightMin: sum(s => s.lightMin), awakeMin: sum(s => s.awakeMin),
            bedMin: minutesOfDay(main.bedtime), wakeMin: minutesOfDay(main.wakeTime),
        };
    }).sort((a, b) => a.date.localeCompare(b.date));
}

export const hasStages = (n: Night) => n.deepMin != null || n.remMin != null || n.lightMin != null;

/** The stages a sleep bar is split into, bottom up: deepest first. Awake is left out, so the bar is the time asleep. */
export const SLEEP_PARTS = [
    { key: "deepMin", color: "var(--chart-sleep-deep)" },
    { key: "lightMin", color: "var(--chart-sleep-light)" },
    { key: "remMin", color: "var(--chart-sleep-rem)" },
] as const;

/** `MiniBars` parts for a row of nights (null: no night that day). */
export const sleepParts = (nights: (Pick<Night, "deepMin" | "lightMin" | "remMin"> | null | undefined)[]) =>
    SLEEP_PARTS.map(p => ({ color: p.color, values: nights.map(n => n?.[p.key] ?? null) }));

/**
 * Average clock time and how far nights stray from it, on a 24 h circle, so 23:30 and 00:30 average to midnight
 * (± 30 min) instead of noon. The spread is the mean distance from the average, in minutes.
 */
export function clockStats(minutes: number[]): { mean: number; spread: number } | null {
    if (!minutes.length) return null;
    const rad = (m: number) => (m / DAY) * 2 * Math.PI;
    const x = minutes.reduce((s, m) => s + Math.cos(rad(m)), 0);
    const y = minutes.reduce((s, m) => s + Math.sin(rad(m)), 0);
    const mean = (((Math.atan2(y, x) / (2 * Math.PI)) * DAY) % DAY + DAY) % DAY;
    const spread = minutes.reduce((s, m) => s + Math.abs(((m - mean + DAY * 1.5) % DAY) - DAY / 2), 0) / minutes.length;
    return { mean: Math.round(mean) % DAY, spread: Math.round(spread) };
}

/** 1370 → "22:50". */
export function clock(min: number): string {
    return `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
}

export interface StageShare { key: "deep" | "rem" | "light" | "awake"; label: string; avgMin: number; sharePct: number }

/** Average minutes in each stage over the nights that report stages, and each one's share of the four together. */
export function stageShares(nights: Night[]): StageShare[] {
    const staged = nights.filter(hasStages);
    if (!staged.length) return [];
    const mean = (get: (n: Night) => number | null) => staged.reduce((s, n) => s + (get(n) ?? 0), 0) / staged.length;
    const rows = [
        { key: "deep" as const, label: t("Deep"), avgMin: mean(n => n.deepMin) },
        { key: "rem" as const, label: t("REM"), avgMin: mean(n => n.remMin) },
        { key: "light" as const, label: t("Light"), avgMin: mean(n => n.lightMin) },
        { key: "awake" as const, label: t("Awake"), avgMin: mean(n => n.awakeMin) },
    ];
    const total = rows.reduce((s, r) => s + r.avgMin, 0);
    return rows.map(r => ({ ...r, sharePct: total ? Math.round((r.avgMin / total) * 1000) / 10 : 0 }));
}
