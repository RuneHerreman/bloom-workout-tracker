import type { ChartPoint } from "../../../components/charts/TimeChart.tsx";
import { localToday } from "../../body/api.ts";
import { shiftDate } from "../../food/timeline.ts";
import { rangeStart, toMs, type Bucket, type RangeKey } from "../range.ts";
import type { MetricDef } from "../metrics.ts";
import { useRange } from "../metric/useRange.ts";
import { locale } from "../../../i18n/index.ts";
import {t} from "../../../i18n/index.ts";

export const fmt = (v: number, digits = 0) => v.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });

/** The page's period and averaging, from the URL, with the dates to ask for. */
export function usePeriod(def: MetricDef) {
    const r = useRange(def);
    const realToday = localToday();
    // 1D on a metric with one value a day: the month ending on that day, so the day has something to stand against.
    // A window in the past (the period arrows) ends on its own day, like a day in 1D does.
    const asked = r.day ?? r.end;
    const today = asked && asked < realToday ? asked : realToday;
    const from = r.range === "1D" ? shiftDate(today, -30) : rangeStart(r.range, today);
    return { ...r, today, from, realToday, metric: def.key };
}

export type Period = ReturnType<typeof usePeriod>;

/** What MetricPage needs from a period. */
export const rangeProps = (p: Period) => ({
    metric: p.metric,
    range: p.range as RangeKey, onRange: p.setRange, buckets: p.buckets, onBucket: p.setBucket,
    day: p.day, today: p.realToday, onDay: p.setDay,
    window: p.range !== "1D" && p.range !== "All" && p.from ? { from: p.from, to: p.today } : undefined, onWindowEnd: p.setEnd,
});

/** One value per bucket start → chart points. */
export const toPoints = (starts: string[], values: Record<string, (number | null)[]>): ChartPoint[] =>
    starts.map((s, i) => ({ t: toMs(s), values: Object.fromEntries(Object.entries(values).map(([k, vs]) => [k, vs[i] ?? null])) }));

export const present = (vs: (number | null)[]) => vs.filter((v): v is number => v != null);
export const avg = (vs: number[]) => (vs.length ? vs.reduce((a, b) => a + b, 0) / vs.length : null);

/** "per day", "per week", "per month". */
export const per = (b: Bucket) => t("per {value}", { value: b.toLowerCase() });
export const perLabel = (b: Bucket) => t("Average {value}", { value: per(b) });

export const dayLabel = (date: string) =>
    new Date(toMs(date)).toLocaleDateString(locale(), { weekday: "short", day: "numeric", month: "short", year: date.slice(0, 4) === String(new Date().getFullYear()) ? undefined : "numeric" });

