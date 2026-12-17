// Ranges (1W … All), buckets (Day / Week / Month) and the date maths the metric pages share. Dates are local
// yyyy-MM-dd strings, weeks start on Monday (like the server's series).

import { shiftDate } from "../food/timeline.ts";
import { locale } from "../../i18n/index.ts";
import {t} from "../../i18n/index.ts";

export type RangeKey = "1D" | "1W" | "1M" | "3M" | "1Y" | "All";
/** Same names as the server's InsightBucket. */
export type Bucket = "Day" | "Week" | "Month";

export const RANGES: readonly RangeKey[] = ["1D", "1W", "1M", "3M", "1Y", "All"];

/** What the range picker says: one letter for one day, week, month or year. The keys stay as they are in the URL. */
export const RANGE_LABEL: Record<RangeKey, string> = { "1D": t("D"), "1W": t("W"), "1M": "M", "3M": "3M", "1Y": t("Y"), All: t("All") };

/** The averaging that makes sense for each range: a day per point stops being readable past half a year. */
export const BUCKETS_FOR: Record<RangeKey, readonly Bucket[]> = {
    "1D": ["Day"],
    "1W": ["Day"],
    "1M": ["Day", "Week"],
    "3M": ["Day", "Week"],
    "1Y": ["Week", "Month"],
    All: ["Week", "Month"],
};

export const BUCKET_LABEL: Record<Bucket, string> = { Day: t("Daily"), Week: t("Weekly"), Month: t("Monthly") };

/** A metric that's measured every day (weight, sleep) shows days for longer than one counted per session. */
export function defaultBucket(range: RangeKey, daily: boolean): Bucket {
    const allowed = BUCKETS_FOR[range];
    if (daily && (range === "1W" || range === "1M" || range === "3M")) return "Day";
    if (range === "1W") return "Day";
    return allowed.includes("Week") && range !== "1Y" && range !== "All" ? "Week" : range === "All" ? "Month" : "Week";
}

const pad = (n: number) => String(n).padStart(2, "0");
const toDate = (s: string) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
const fromDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export const toMs = (date: string) => toDate(date).getTime();

/** The first day of a range ending today; null for All (the data decides). */
export function rangeStart(range: RangeKey, today: string): string | null {
    const d = toDate(today);
    switch (range) {
        case "1D": return today;
        case "1W": return shiftDate(today, -6);
        case "1M": return fromDate(new Date(d.getFullYear(), d.getMonth() - 1, d.getDate() + 1));
        case "3M": return fromDate(new Date(d.getFullYear(), d.getMonth() - 3, d.getDate() + 1));
        case "1Y": return fromDate(new Date(d.getFullYear() - 1, d.getMonth(), d.getDate() + 1));
        case "All": return null;
    }
}

/** The end of the same-length window before (`-1`) or after (`1`) the one ending on `end`: a week, a month, 3 months, a year. */
export function shiftWindow(end: string, range: RangeKey, dir: -1 | 1): string {
    const d = toDate(end);
    switch (range) {
        case "1D": return shiftDate(end, dir);
        case "1W": return shiftDate(end, 7 * dir);
        case "1M": return fromDate(new Date(d.getFullYear(), d.getMonth() + dir, d.getDate()));
        case "3M": return fromDate(new Date(d.getFullYear(), d.getMonth() + 3 * dir, d.getDate()));
        case "1Y": return fromDate(new Date(d.getFullYear() + dir, d.getMonth(), d.getDate()));
        case "All": return end;
    }
}

/** A window for the period stepper: "8 – 14 Dec", "15 Nov – 14 Dec", "15 Dec 2025 – 14 Dec 2026". */
export function windowLabel(from: string, to: string): string {
    const a = toDate(from), b = toDate(to);
    const thisYear = new Date().getFullYear();
    const yearOf = (d: Date) => (a.getFullYear() !== b.getFullYear() || d.getFullYear() !== thisYear ? "numeric" : undefined);
    const end = b.toLocaleDateString(locale(), { day: "numeric", month: "short", year: yearOf(b) });
    const start = a.toLocaleDateString(locale(), {
        day: "numeric", month: a.getMonth() === b.getMonth() && a.getFullYear() === b.getFullYear() ? undefined : "short",
        year: a.getFullYear() !== b.getFullYear() ? "numeric" : undefined,
    });
    return `${start} – ${end}`;
}

export function bucketStart(date: string, bucket: Bucket): string {
    const d = toDate(date);
    if (bucket === "Week") return shiftDate(date, -((d.getDay() + 6) % 7));
    if (bucket === "Month") return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-01`;
    return date;
}

export function nextBucket(start: string, bucket: Bucket): string {
    const d = toDate(start);
    if (bucket === "Week") return shiftDate(start, 7);
    if (bucket === "Month") return fromDate(new Date(d.getFullYear(), d.getMonth() + 1, 1));
    return shiftDate(start, 1);
}

/** Every bucket start touching [from, to], oldest first. */
export function bucketStarts(from: string, to: string, bucket: Bucket): string[] {
    const out: string[] = [];
    for (let b = bucketStart(from, bucket); b <= to; b = nextBucket(b, bucket)) out.push(b);
    return out;
}

/** Roughly one bucket, for laying bars out. */
export const bucketMs = (bucket: Bucket) => (bucket === "Day" ? 1 : bucket === "Week" ? 7 : 30.44) * 86_400_000;

/** What a point covers, for the header while you scrub: "Tue 8 Dec", "Week of 7 Dec", "December 2026". */
export function bucketLabel(start: string, bucket: Bucket): string {
    const d = toDate(start);
    if (bucket === "Month") return d.toLocaleDateString(locale(), { month: "long", year: "numeric" });
    const day = d.toLocaleDateString(locale(), { day: "numeric", month: "short", year: d.getFullYear() === new Date().getFullYear() ? undefined : "numeric" });
    return bucket === "Week" ? t("Week of {day}", { day }) : `${d.toLocaleDateString(locale(), { weekday: "short" })} ${day}`;
}

/**
 * Groups dated readings into buckets and reduces each bucket (mean, sum, last…). Buckets without readings are null,
 * so a line skips them and a bar stays empty.
 */
export function bucketize<T>(items: T[], dateOf: (entry: T) => string, valueOf: (entry: T) => number | null,
    from: string, to: string, bucket: Bucket, reduce: (values: number[]) => number = mean): { start: string; value: number | null }[] {
    const groups = new Map<string, number[]>();
    for (const it of items) {
        const date = dateOf(it);
        const v = valueOf(it);
        if (date < from || date > to || v == null) continue;
        const key = bucketStart(date, bucket);
        groups.set(key, [...(groups.get(key) ?? []), v]);
    }
    return bucketStarts(from, to, bucket).map(start => {
        const vs = groups.get(start);
        return { start, value: vs?.length ? reduce(vs) : null };
    });
}

export const mean = (vs: number[]) => vs.reduce((a, b) => a + b, 0) / vs.length;
