import { useMemo } from "react";
import { getHealth, peekHealth, type HealthData } from "../../health/api.ts";
import { shiftDate } from "../../food/timeline.ts";
import MetricPage from "../metric/MetricPage.tsx";
import { loadingModel, signed, toneOf, type MetricModel } from "../metric/model.ts";
import { useLoad } from "../metric/useLoad.ts";
import { bucketize, bucketLabel } from "../range.ts";
import type { MetricDef } from "../metrics.ts";
import { avg, dayLabel, fmt, per, perLabel, present, rangeProps, toPoints, usePeriod, type Period } from "./shared.ts";

/** The health API reads at most 2000 days at once: "All" goes back that far. */
const ALL_DAYS = 1999;

function useHealth(p: Period) {
    const from = p.from ?? shiftDate(p.today, -ALL_DAYS);
    const r = useLoad(`${from}|${p.today}`, () => getHealth(from, p.today), () => peekHealth(from, p.today));
    return { ...r, from };
}

const hm = (hours: number) => `${Math.floor(hours)}h ${String(Math.round((hours % 1) * 60)).padStart(2, "0")}m`;

interface Daily { date: string; value: number }

/** One reading per day → a chart and its numbers. */
function dailyModel(p: Period, health: HealthData | undefined, loading: boolean, error: string | null, from: string, o: {
    days: (h: HealthData) => Daily[];
    kind: "bars" | "line";
    format: (v: number) => string;
    unit?: string;
    target?: number;
    targetLabel?: string;
    upIsGood: boolean | null;
    legend: string;
    note: string;
    empty: string;
    extraFacts?: (days: Daily[]) => { label: string; value: string }[];
}): MetricModel {
    if (!health) return { ...loadingModel(p.bucket), loading, error };
    const days = o.days(health).filter(d => d.date >= from && d.date <= p.today).sort((a, b) => a.date.localeCompare(b.date));
    // "All" starts at the first reading, not 2000 days back.
    const start = p.from ?? days[0]?.date ?? p.today;
    const b = bucketize(days, d => d.date, d => d.value, start, p.today, p.bucket);
    const vals = days.map(d => d.value);
    const mean = avg(vals);
    const firstB = present(b.map(x => x.value)), change = firstB.length > 1 ? firstB[firstB.length - 1] - firstB[0] : null;
    return {
        loading: false, error, bucket: p.bucket,
        empty: days.length ? null : o.empty,
        starts: b.map(x => x.start),
        points: toPoints(b.map(x => x.start), { v: b.map(x => x.value) }),
        series: [{ key: "v", label: o.legend, kind: o.kind, color: "var(--chart-1)" }],
        target: o.target ?? null,
        fromZero: o.kind === "bars",
        summary: {
            label: p.bucket === "Day" ? "Average" : perLabel(p.bucket), value: mean == null ? "–" : o.format(mean), unit: o.unit,
            diff: change == null ? null : { label: "Difference", value: `${signed(change, Math.abs(change) < 10 ? 1 : 0)}${o.unit ? ` ${o.unit}` : ""}`, tone: toneOf(change, o.upIsGood) },
        },
        pointHeadline: i => ({ value: b[i].value == null ? "–" : o.format(b[i].value!), unit: o.unit }),
        legend: [
            { label: o.legend, color: "var(--chart-1)", kind: o.kind === "bars" ? "bar" : "line", note: p.bucket === "Day" ? o.note : `${o.note} Averaged ${per(p.bucket)}.` },
            ...(o.target != null ? [{ label: o.targetLabel ?? "Target", color: "var(--chart-target)", kind: "target" as const }] : []),
        ],
        facts: vals.length ? [
            { label: "Days with data", value: fmt(vals.length) },
            { label: "Highest", value: `${o.format(Math.max(...vals))}${o.unit ? ` ${o.unit}` : ""}` },
            { label: "Lowest", value: `${o.format(Math.min(...vals))}${o.unit ? ` ${o.unit}` : ""}` },
            ...(o.extraFacts?.(days) ?? []),
        ] : [],
        rows: p.bucket === "Day"
            ? [...days].reverse().map(d => ({ key: d.date, label: dayLabel(d.date), value: `${o.format(d.value)}${o.unit ? ` ${o.unit}` : ""}` }))
            : [...b].reverse().filter(x => x.value != null).map(x => ({ key: x.start, label: bucketLabel(x.start, p.bucket), value: `${o.format(x.value!)}${o.unit ? ` ${o.unit}` : ""}`, sub: "average" })),
    };
}

const noSource = "Connect a health source (Google Health, an import) to see this.";

function sleepDays(h: HealthData): Daily[] {
    const byDay = new Map<string, number>();
    h.sleep.forEach(s => byDay.set(s.date, (byDay.get(s.date) ?? 0) + s.asleepMin));
    return [...byDay].map(([date, min]) => ({ date, value: min / 60 }));
}

export function SleepMetric({ def }: { def: MetricDef }) {
    const p = usePeriod(def);
    const { data, loading, error, from } = useHealth(p);
    const model = useMemo(() => dailyModel(p, data, loading, error, from, {
        days: sleepDays, kind: "bars", format: hm, target: 8, targetLabel: "8 hours", upIsGood: true,
        legend: "Time asleep", note: "Naps count towards the day you woke up.", empty: noSource,
        extraFacts: days => [
            { label: "Nights of 7h+", value: `${days.filter(d => d.value >= 7).length} of ${days.length}` },
            ...stageFacts(data),
        ],
    }), [p, data, loading, error, from]);
    return <MetricPage title={def.title} model={model} {...rangeProps(p)} />;
}

/** Average minutes per night in each sleep stage, over the nights that report it. */
function stageFacts(h: HealthData | null | undefined) {
    if (!h) return [];
    const stages: [string, (s: HealthData["sleep"][number]) => number | null][] = [
        ["Deep sleep", s => s.deepMin], ["REM sleep", s => s.remMin], ["Light sleep", s => s.lightMin], ["Awake in bed", s => s.awakeMin],
    ];
    return stages.flatMap(([label, get]) => {
        const v = h.sleep.map(get).filter((x): x is number => x != null);
        return v.length ? [{ label: `${label} (avg)`, value: hm(v.reduce((a, b) => a + b, 0) / v.length / 60) }] : [];
    });
}

export function HrvMetric({ def }: { def: MetricDef }) {
    const p = usePeriod(def);
    const { data, loading, error, from } = useHealth(p);
    const model = useMemo(() => dailyModel(p, data, loading, error, from, {
        days: h => h.heart.filter(x => x.hrvRmssdMs != null).map(x => ({ date: x.date, value: x.hrvRmssdMs! })),
        kind: "line", format: v => fmt(v), unit: "ms", upIsGood: true,
        legend: "HRV (RMSSD)", note: "Higher than your normal usually means you've recovered well.", empty: noSource,
    }), [p, data, loading, error, from]);
    return <MetricPage title={def.title} model={model} {...rangeProps(p)} />;
}

export function RestingHrMetric({ def }: { def: MetricDef }) {
    const p = usePeriod(def);
    const { data, loading, error, from } = useHealth(p);
    const model = useMemo(() => dailyModel(p, data, loading, error, from, {
        days: h => h.heart.filter(x => x.restingHr != null).map(x => ({ date: x.date, value: x.restingHr! })),
        kind: "line", format: v => fmt(v), unit: "bpm", upIsGood: false,
        legend: "Resting heart rate", note: "Lower than your normal usually means good fitness and recovery.", empty: noSource,
    }), [p, data, loading, error, from]);
    return <MetricPage title={def.title} model={model} {...rangeProps(p)} />;
}

export function StepsMetric({ def }: { def: MetricDef }) {
    const p = usePeriod(def);
    const { data, loading, error, from } = useHealth(p);
    const model = useMemo(() => dailyModel(p, data, loading, error, from, {
        days: h => h.activity.filter(x => x.steps != null).map(x => ({ date: x.date, value: x.steps! })),
        kind: "bars", format: v => fmt(v), target: 10_000, targetLabel: "10,000 steps", upIsGood: true,
        legend: "Steps", note: "From your preferred source for that day.", empty: noSource,
        extraFacts: days => [{ label: "Days over 10,000", value: `${days.filter(d => d.value >= 10_000).length} of ${days.length}` }],
    }), [p, data, loading, error, from]);
    return <MetricPage title={def.title} model={model} {...rangeProps(p)} />;
}
