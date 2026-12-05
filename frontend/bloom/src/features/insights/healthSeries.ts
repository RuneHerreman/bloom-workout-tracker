// Health data as chart series: one point per calendar day with the 7-day average and
// a personal baseline band, plus the numbers for each panel's stat row.

import type { GetHealthDataOutput } from "../../assets/js/data/apiTypes.ts";
import { localTime } from "./bodySeries.ts";
import type { Range } from "./analysis.ts";

/** Days averaged by the rolling line. */
export const AVG_DAYS = 7;
/** A rolling average needs this many readings in its window, so one stray day isn't called a trend. */
export const AVG_MIN_READINGS = 3;
/** Days before each point that make up its baseline. */
export const BASELINE_DAYS = 60;
/** The baseline band needs this many readings before it's drawn. */
export const BASELINE_MIN_READINGS = 14;
/** Days fetched before a period's start, so its first points already have an average and a baseline. */
const LOOKBACK_DAYS = BASELINE_DAYS;
/** Shown as the reference line on the steps chart. */
export const STEPS_GOAL = 10_000;

export type HealthMetric = "steps" | "sleep" | "restingHr" | "hrv";

export interface DayPoint {
    date: string;
    /** Local midnight, ms: the chart's time axis. */
    t: number;
    value: number | null;
    avg: number | null;
    /** Baseline mean ± one standard deviation over the days before. */
    band: [number, number] | null;
}

export interface SleepDetail { asleepMin: number; deepMin: number | null; remMin: number | null; lightMin: number | null; awakeMin: number | null; score: number | null }

export interface MetricSeries {
    points: DayPoint[];
    /** Sources that supplied the days in the period, most used first. */
    sources: string[];
    /** Readings inside the period. */
    count: number;
    average: number | null;
    latest: { date: string; value: number } | null;
}

/** yyyy-MM-dd of a local date. */
export function isoDate(d: Date): string {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
/** Calendar arithmetic, so a clock change never shifts the date. */
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

/** The dates to request for a period: the period plus the look-back, capped at what the API allows. */
export function fetchWindow(range: Range, maxDays = 2000): { from: string; to: string } {
    const end = startOfDay(range.end);
    const wanted = addDays(range.start, -LOOKBACK_DAYS);
    const earliest = addDays(end, -maxDays);
    return { from: isoDate(wanted < earliest ? earliest : wanted), to: isoDate(end) };
}

/** Each day's value for a metric, with the source it came from. Sleep is hours asleep, summed over the night and naps. */
export function readings(data: GetHealthDataOutput, metric: HealthMetric): Map<string, { value: number; source: string }> {
    const out = new Map<string, { value: number; source: string }>();
    if (metric === "sleep") {
        for (const s of data.sleep) {
            const prev = out.get(s.date);
            out.set(s.date, { value: (prev?.value ?? 0) + s.asleepMin / 60, source: s.source });
        }
        return out;
    }
    if (metric === "steps") {
        for (const a of data.activity) if (a.steps != null) out.set(a.date, { value: a.steps, source: a.source });
        return out;
    }
    for (const h of data.heart) {
        const v = metric === "restingHr" ? h.restingHr : h.hrvRmssdMs;
        if (v != null) out.set(h.date, { value: v, source: h.source });
    }
    return out;
}

/** Stage minutes per wake date, summed over the night and naps; a stage stays null when no session reported it. */
export function sleepDetails(data: GetHealthDataOutput): Map<string, SleepDetail> {
    const add = (a: number | null, b: number | null) => (a == null && b == null ? null : (a ?? 0) + (b ?? 0));
    const out = new Map<string, SleepDetail>();
    for (const s of data.sleep) {
        const p = out.get(s.date);
        out.set(s.date, p
            ? { asleepMin: p.asleepMin + s.asleepMin, deepMin: add(p.deepMin, s.deepMin), remMin: add(p.remMin, s.remMin),
                lightMin: add(p.lightMin, s.lightMin), awakeMin: add(p.awakeMin, s.awakeMin), score: s.score ?? p.score }
            : { asleepMin: s.asleepMin, deepMin: s.deepMin, remMin: s.remMin, lightMin: s.lightMin, awakeMin: s.awakeMin, score: s.score });
    }
    return out;
}

function mean(values: number[]): number {
    return values.reduce((n, v) => n + v, 0) / values.length;
}

function stdDev(values: number[], m: number): number {
    return Math.sqrt(values.reduce((n, v) => n + (v - m) ** 2, 0) / values.length);
}

/**
 * One point per calendar day of the period (a missing day is a gap, not a zero), each with the average of the
 * last 7 days and, with enough history, a baseline band from the 60 days before it.
 */
export function buildMetric(data: GetHealthDataOutput, metric: HealthMetric, range: Range): MetricSeries {
    const byDate = readings(data, metric);
    const first = startOfDay(range.start), last = startOfDay(range.end);
    // Every day from the look-back on, so windows at the period's start see the history before it.
    const days: { date: string; t: number; value: number | null }[] = [];
    for (let d = addDays(first, -LOOKBACK_DAYS); d <= last; d = addDays(d, 1)) {
        const date = isoDate(d);
        days.push({ date, t: localTime(date), value: byDate.get(date)?.value ?? null });
    }

    const points: DayPoint[] = [];
    const sourceCount = new Map<string, number>();
    let latest: MetricSeries["latest"] = null;
    const inPeriod: number[] = [];
    for (let i = LOOKBACK_DAYS; i < days.length; i++) {
        const day = days[i];
        const week = days.slice(i - AVG_DAYS + 1, i + 1).flatMap(d => (d.value == null ? [] : [d.value]));
        const before = days.slice(i - BASELINE_DAYS, i).flatMap(d => (d.value == null ? [] : [d.value]));
        let band: DayPoint["band"] = null;
        if (before.length >= BASELINE_MIN_READINGS) {
            const m = mean(before), sd = stdDev(before, m);
            band = [round(m - sd), round(m + sd)];
        }
        points.push({
            date: day.date,
            t: day.t,
            value: day.value == null ? null : round(day.value),
            avg: week.length >= AVG_MIN_READINGS ? round(mean(week)) : null,
            band,
        });
        if (day.value != null) {
            inPeriod.push(day.value);
            latest = { date: day.date, value: round(day.value) };
            const src = byDate.get(day.date)!.source;
            sourceCount.set(src, (sourceCount.get(src) ?? 0) + 1);
        }
    }

    return {
        points,
        sources: [...sourceCount.entries()].sort((a, b) => b[1] - a[1]).map(([s]) => s),
        count: inPeriod.length,
        average: inPeriod.length ? round(mean(inPeriod)) : null,
        latest,
    };
}

const round = (v: number) => Math.round(v * 10) / 10;

/** Whether there is anything to show at all in the fetched window. */
export const hasHealthData = (data: GetHealthDataOutput | null) =>
    !!data && (data.activity.length > 0 || data.sleep.length > 0 || data.heart.length > 0);

/** Source names as people know them: "GoogleHealth" → "Google Health", "Ingest" → "Health API". */
export function sourceLabel(source: string): string {
    if (source === "Ingest") return "Health API";
    if (source === "FileImport") return "File import";
    return source.replace(/([a-z])([A-Z])/g, "$1 $2");
}

/** "7 h 25 m" */
export function formatHours(hours: number): string {
    const total = Math.round(hours * 60);
    const h = Math.floor(total / 60), m = total % 60;
    return h ? `${h} h ${String(m).padStart(2, "0")} m` : `${m} m`;
}
