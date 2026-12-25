import { useMemo } from "react";
import PageHeader from "../../../components/ui/PageHeader.tsx";
import Vo2EstimateCard from "../components/Vo2EstimateCard.tsx";
import InsightNotes from "../components/InsightNotes.tsx";
import type { InsightOutcome } from "../useInsights.ts";
import SleepTimingCard from "../components/SleepTimingCard.tsx";
import { PeerCard } from "../components/PeerChip.tsx";
import { usePeerBand } from "../usePeer.ts";
import { getVo2MaxEstimate } from "../api.ts";
import { getHealth, peekHealth, type HealthData } from "../../health/api.ts";
import { shiftDate } from "../../food/timeline.ts";
import MetricPage from "../metric/MetricPage.tsx";
import { loadingModel, signed, toneOf, type MetricModel } from "../metric/model.ts";
import { useLoad } from "../metric/useLoad.ts";
import { bucketize, bucketLabel } from "../range.ts";
import type { MetricDef } from "../metrics.ts";
import { avg, dayLabel, fmt, per, perLabel, present, rangeProps, toPoints, usePeriod, type Period } from "./shared.ts";
import { clock, clockStats, hasStages, stageShares, toNights, type Night } from "../sleepStats.ts";
import {t} from "../../../i18n/index.ts";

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
            label: p.bucket === "Day" ? t("Average") : perLabel(p.bucket), value: mean == null ? "–" : o.format(mean), unit: o.unit,
            diff: change == null ? null : { label: t("Difference"), value: `${signed(change, Math.abs(change) < 10 ? 1 : 0)}${o.unit ? ` ${o.unit}` : ""}`, tone: toneOf(change, o.upIsGood) },
        },
        pointHeadline: i => ({ value: b[i].value == null ? "–" : o.format(b[i].value!), unit: o.unit }),
        legend: [
            { label: o.legend, color: "var(--chart-1)", kind: o.kind === "bars" ? "bar" : "line", note: p.bucket === "Day" ? o.note : t("{note} Averaged {value}.", { note: o.note, value: per(p.bucket) }) },
            ...(o.target != null ? [{ label: o.targetLabel ?? t("Target"), color: "var(--chart-target)", kind: "target" as const }] : []),
        ],
        facts: vals.length ? [
            { label: t("Days with data"), value: fmt(vals.length) },
            { label: t("Highest"), value: `${o.format(Math.max(...vals))}${o.unit ? ` ${o.unit}` : ""}` },
            { label: t("Lowest"), value: `${o.format(Math.min(...vals))}${o.unit ? ` ${o.unit}` : ""}` },
            ...(o.extraFacts?.(days) ?? []),
        ] : [],
        rows: p.bucket === "Day"
            ? [...days].reverse().map(d => ({ key: d.date, label: dayLabel(d.date), value: `${o.format(d.value)}${o.unit ? ` ${o.unit}` : ""}` }))
            : [...b].reverse().filter(x => x.value != null).map(x => ({ key: x.start, label: bucketLabel(x.start, p.bucket), value: `${o.format(x.value!)}${o.unit ? ` ${o.unit}` : ""}`, sub: "average" })),
    };
}

const noSource = t("Connect a health source (Google Health, an import) to see this.");

const STAGES = [
    { key: "deep", label: t("Deep"), color: "var(--chart-sleep-deep)", pick: (n: Night) => n.deepMin },
    { key: "rem", label: "REM", color: "var(--chart-sleep-rem)", pick: (n: Night) => n.remMin },
    { key: "light", label: t("Light"), color: "var(--chart-sleep-light)", pick: (n: Night) => n.lightMin },
    { key: "awake", label: t("Awake"), color: "var(--chart-sleep-awake)", pick: (n: Night) => n.awakeMin },
] as const;

const minToHm = (min: number) => (min < 60 ? `${Math.round(min)}m` : hm(min / 60));

/** Stacked stages per night; a night without stages is one total bar. */
function sleepModel(p: Period, health: HealthData | undefined, loading: boolean, error: string | null, from: string): MetricModel {
    if (!health) return { ...loadingModel(p.bucket), loading, error };
    const nights = toNights(health.sleep).filter(n => n.date >= from && n.date <= p.today);
    const start = p.from ?? nights[0]?.date ?? p.today;
    const bucketOf = (pick: (n: Night) => number | null) => bucketize(nights, n => n.date, pick, start, p.today, p.bucket);
    const stage = STAGES.map(s => bucketOf(n => (hasStages(n) ? (s.pick(n) ?? 0) / 60 : null)));
    const plain = bucketOf(n => (hasStages(n) ? null : n.asleepMin / 60));
    const asleep = bucketOf(n => n.asleepMin / 60);
    const starts = asleep.map(x => x.start);
    // A bucket with staged nights shows its stages; the total bar is only for buckets that have none.
    const staged = (i: number) => stage[0][i].value != null;
    const mins = nights.map(n => n.asleepMin);
    const meanMin = mins.length ? mins.reduce((a, b) => a + b, 0) / mins.length : null;
    const barSum = (i: number) => stage.reduce((entry, s) => entry + (s[i].value ?? 0), 0);
    const bedtimes = clockStats(nights.map(n => n.bedMin)), wakes = clockStats(nights.map(n => n.wakeMin));
    const shares = stageShares(nights);
    const tail = p.bucket === "Day" ? "" : t(" Averaged {value}.", { value: per(p.bucket) });

    return {
        loading: false, error, bucket: p.bucket,
        empty: nights.length ? null : noSource,
        starts,
        points: toPoints(starts, {
            ...Object.fromEntries(STAGES.map((s, si) => [s.key, stage[si].map(x => x.value)])),
            total: plain.map((x, i) => (staged(i) ? null : x.value)),
        }),
        series: [
            ...STAGES.map(s => ({ key: s.key, label: s.label, kind: "bars" as const, color: s.color, stack: "sleep" })),
            { key: "total", label: t("Time asleep"), kind: "bars" as const, color: "var(--chart-1)", stack: "sleep" },
        ],
        target: 8, fromZero: true,
        summary: { label: p.bucket === "Day" ? t("Average") : perLabel(p.bucket), value: meanMin == null ? "–" : minToHm(meanMin) },
        pointHeadline: i => ({ value: asleep[i].value == null ? "–" : hm(asleep[i].value!), unit: staged(i) ? t("of {value} in bed", { value: hm(barSum(i)) }) : undefined }),
        legend: [
            ...STAGES.map(s => ({ label: s.label, color: s.color, kind: "bar" as const })),
            { label: t("Total (no stages)"), color: "var(--chart-1)", kind: "bar" as const, note: t("Nights where your source reports no stages.{tail}", { tail }) },
            { label: t("8 hours"), color: "var(--chart-target)", kind: "target" as const },
        ],
        facts: [],
        factGroups: nights.length ? [
            { label: t("Duration"), stats: [
                { label: t("Average"), value: minToHm(meanMin!) },
                { label: t("Highest"), value: minToHm(Math.max(...mins)) },
                { label: t("Lowest"), value: minToHm(Math.min(...mins)) },
                { label: t("Nights of 7h+"), value: t("{count} of {count2}", { count: nights.filter(n => n.asleepMin >= 420).length, count2: nights.length }) },
            ] },
            ...(shares.length ? [{ label: t("Stages"), stats: shares.map(s => ({
                label: s.label, value: minToHm(s.avgMin), unit: `${fmt(s.sharePct)}%`,
                color: STAGES.find(x => x.key === s.key)!.color, share: s.sharePct,
            })) }] : []),
            { label: t("Consistency"), stats: [
                { label: t("Average bedtime"), value: clock(bedtimes!.mean) },
                { label: t("Average wake time"), value: clock(wakes!.mean) },
                { label: t("Bedtime spread"), value: `± ${bedtimes!.spread} min` },
                { label: t("Wake time spread"), value: `± ${wakes!.spread} min` },
            ] },
        ] : undefined,
        rows: p.bucket === "Day"
            ? [...nights].reverse().map(n => ({ key: n.date, label: dayLabel(n.date), value: minToHm(n.asleepMin), sub: t("{value} to {value2}", { value: clock(n.bedMin), value2: clock(n.wakeMin) }) }))
            : [...asleep].reverse().filter(x => x.value != null).map(x => ({ key: x.start, label: bucketLabel(x.start, p.bucket), value: hm(x.value!), sub: "average" })),
    };
}

/** What goes together with this page's night (#322), under what goes together with performance. */
const nights = (page: string, outcome: InsightOutcome) =>
    <InsightNotes page={page} outcomes={[outcome]} max={3} reach label={t("What goes together with your nights")} />;

export function SleepMetric({ def }: { def: MetricDef }) {
    const p = usePeriod(def);
    const { data, loading, error, from } = useHealth(p);
    const model = useMemo(() => sleepModel(p, data, loading, error, from), [p, data, loading, error, from]);
    return (
        <MetricPage title={def.title} model={model} {...rangeProps(p)} insights={<><InsightNotes page="sleep" topic="Sleep" max={2} reach />{nights("sleep-nights", "NightSleep")}</>}>
            <SleepTimingCard />
        </MetricPage>
    );
}

export function HrvMetric({ def }: { def: MetricDef }) {
    const p = usePeriod(def);
    const { data, loading, error, from } = useHealth(p);
    const model = useMemo(() => dailyModel(p, data, loading, error, from, {
        days: h => h.heart.filter(x => x.hrvRmssdMs != null).map(x => ({ date: x.date, value: x.hrvRmssdMs! })),
        kind: "line", format: v => fmt(v), unit: "ms", upIsGood: true,
        legend: "HRV (RMSSD)", note: t("Higher than your normal usually means you've recovered well."), empty: noSource,
    }), [p, data, loading, error, from]);
    return <MetricPage title={def.title} model={model} {...rangeProps(p)} insights={<><InsightNotes page="hrv" topic="Hrv" max={2} reach />{nights("hrv-nights", "NightHrv")}</>} />;
}

export function RestingHrMetric({ def }: { def: MetricDef }) {
    const p = usePeriod(def);
    const { data, loading, error, from } = useHealth(p);
    const model = useMemo(() => dailyModel(p, data, loading, error, from, {
        days: h => h.heart.filter(x => x.restingHr != null).map(x => ({ date: x.date, value: x.restingHr! })),
        kind: "line", format: v => fmt(v), unit: "bpm", upIsGood: false,
        legend: t("Resting heart rate"), note: t("Lower than your normal usually means good fitness and recovery."), empty: noSource,
    }), [p, data, loading, error, from]);
    return <MetricPage title={def.title} model={model} {...rangeProps(p)} insights={<><InsightNotes page="resting-hr" topic="Hrv" max={2} reach />{nights("resting-hr-nights", "NightRestingHr")}</>} />;
}

export function HeartRateMetric({ def }: { def: MetricDef }) {
    const p = usePeriod(def);
    const { data, loading, error, from } = useHealth(p);
    const model = useMemo(() => dailyModel(p, data, loading, error, from, {
        days: h => h.heartRate.map(x => ({ date: x.date, value: x.avgBpm })),
        kind: "line", format: v => fmt(v), unit: "bpm", upIsGood: null,
        legend: t("Average heart rate"), note: t("The average of every reading that day, from your watch."), empty: noSource,
        extraFacts: days => {
            const shown = new Set(days.map(d => d.date));
            const mine = data?.heartRate.filter(x => shown.has(x.date)) ?? [];
            return mine.length ? [
                { label: t("Lowest reading"), value: `${fmt(Math.min(...mine.map(x => x.minBpm)))} bpm` },
                { label: t("Highest reading"), value: `${fmt(Math.max(...mine.map(x => x.maxBpm)))} bpm` },
            ] : [];
        },
    }), [p, data, loading, error, from]);
    return <MetricPage title={def.title} model={model} {...rangeProps(p)} />;
}

/** A run of 5 km is the shortest best effort of 3 km and up that Bloom times. */
const noEstimate = t("No estimate yet. It needs a run of at least 5 km, recorded with GPS in the last 90 days. A health source that measures VO2 max works too.");

export function Vo2MaxMetric({ def }: { def: MetricDef }) {
    const p = usePeriod(def);
    const { data, loading, error, from } = useHealth(p);
    const today = p.realToday;
    const asked = useLoad(`vo2-estimate|${today}`, () => getVo2MaxEstimate(today));
    const estimate = asked.data?.estimate;
    const needsRun = !!asked.data?.enabled && !asked.data.hasWatchValue;
    const model = useMemo(() => dailyModel(p, data, loading || asked.loading, error, from, {
        days: h => h.heart.filter(x => x.vo2Max != null).map(x => ({ date: x.date, value: x.vo2Max! })),
        kind: "line", format: v => fmt(v, 1), unit: "ml/kg/min", upIsGood: true,
        legend: t("VO2 max"), note: t("Your watch's estimate of how much oxygen you can use; higher is fitter."),
        empty: needsRun ? noEstimate : noSource,
    }), [p, data, loading, asked.loading, error, from, needsRun]);
    const latest = data?.heart.filter(x => x.vo2Max != null).sort((a, b) => a.date.localeCompare(b.date)).at(-1)?.vo2Max ?? estimate?.value;
    const band = usePeerBand("vo2Max", t("Typical range for your age and sex (40th to 80th percentile)"));
    const card = estimate && <Vo2EstimateCard estimate={estimate} />;
    const peer = <PeerCard metric="vo2Max" value={latest} source={t("Cooper Institute norms.")} />;
    // Without watch readings in the range there's no chart to draw: the estimate is the page.
    if (card && !model.loading && !model.error && model.empty)
        return (
            <div className="metric-page">
                <PageHeader title={def.title} back={{ to: "/insights", label: t("Insights") }} />
                <div className="page-body reading metric-body">{card}{peer}</div>
            </div>
        );
    return <MetricPage title={def.title} model={{ ...model, refBand: band }} {...rangeProps(p)}>{card}{peer}</MetricPage>;
}

export function Spo2Metric({ def }: { def: MetricDef }) {
    const p = usePeriod(def);
    const { data, loading, error, from } = useHealth(p);
    const model = useMemo(() => dailyModel(p, data, loading, error, from, {
        days: h => h.heart.filter(x => x.spO2Pct != null).map(x => ({ date: x.date, value: x.spO2Pct! })),
        kind: "line", format: v => fmt(v, 1), unit: "%", upIsGood: null,
        legend: t("Blood oxygen"), note: t("The daily average. Most people sit between 95 and 100 percent."), empty: noSource,
    }), [p, data, loading, error, from]);
    return <MetricPage title={def.title} model={model} {...rangeProps(p)} />;
}

export function RespiratoryRateMetric({ def }: { def: MetricDef }) {
    const p = usePeriod(def);
    const { data, loading, error, from } = useHealth(p);
    const model = useMemo(() => dailyModel(p, data, loading, error, from, {
        days: h => h.heart.filter(x => x.respiratoryRate != null).map(x => ({ date: x.date, value: x.respiratoryRate! })),
        kind: "line", format: v => fmt(v, 1), unit: t("per min"), upIsGood: null,
        legend: t("Respiratory rate"), note: t("Breaths per minute while you sleep; it rises a little when you are ill or worn down."), empty: noSource,
    }), [p, data, loading, error, from]);
    return <MetricPage title={def.title} model={model} {...rangeProps(p)} />;
}

export function StepsMetric({ def }: { def: MetricDef }) {
    const p = usePeriod(def);
    const { data, loading, error, from } = useHealth(p);
    const model = useMemo(() => dailyModel(p, data, loading, error, from, {
        days: h => h.activity.filter(x => x.steps != null).map(x => ({ date: x.date, value: x.steps! })),
        kind: "bars", format: v => fmt(v), target: 10_000, targetLabel: t("10,000 steps"), upIsGood: true,
        legend: t("Steps"), note: t("From your preferred source for that day."), empty: noSource,
        extraFacts: days => [{ label: t("Days over 10,000"), value: t("{count} of {count2}", { count: days.filter(d => d.value >= 10_000).length, count2: days.length }) }],
    }), [p, data, loading, error, from]);
    return <MetricPage title={def.title} model={model} {...rangeProps(p)} />;
}
