import type { ChartPoint } from "../../../components/charts/TimeChart.tsx";
import { localToday } from "../../body/api.ts";
import { shiftDate } from "../../food/timeline.ts";
import { rangeStart, toMs, type Bucket, type RangeKey } from "../range.ts";
import type { MetricDef } from "../metrics.ts";
import { useRange } from "../metric/useRange.ts";

export const fmt = (v: number, digits = 0) => v.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });

/** The page's period and averaging, from the URL, with the dates to ask for. */
export function usePeriod(def: MetricDef) {
    const r = useRange(def);
    const realToday = localToday();
    // 1D on a metric with one value a day: the month ending on that day, so the day has something to stand against.
    const today = r.day && r.day < realToday ? r.day : realToday;
    const from = r.range === "1D" ? shiftDate(today, -30) : rangeStart(r.range, today);
    return { ...r, today, from, realToday };
}

export type Period = ReturnType<typeof usePeriod>;

/** What MetricPage needs from a period. */
export const rangeProps = (p: Period) => ({
    range: p.range as RangeKey, onRange: p.setRange, buckets: p.buckets, onBucket: p.setBucket,
    day: p.day, today: p.realToday, onDay: p.setDay,
});

/** One value per bucket start → chart points. */
export const toPoints = (starts: string[], values: Record<string, (number | null)[]>): ChartPoint[] =>
    starts.map((s, i) => ({ t: toMs(s), values: Object.fromEntries(Object.entries(values).map(([k, vs]) => [k, vs[i] ?? null])) }));

export const present = (vs: (number | null)[]) => vs.filter((v): v is number => v != null);
export const avg = (vs: number[]) => (vs.length ? vs.reduce((a, b) => a + b, 0) / vs.length : null);

/** "per day", "per week", "per month". */
export const per = (b: Bucket) => `per ${b.toLowerCase()}`;
export const perLabel = (b: Bucket) => `Average ${per(b)}`;

export const dayLabel = (date: string) =>
    new Date(toMs(date)).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: date.slice(0, 4) === String(new Date().getFullYear()) ? undefined : "numeric" });

