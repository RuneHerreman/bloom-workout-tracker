import { useMemo } from "react";
import { useParams } from "react-router-dom";
import MetricPage from "../metric/MetricPage.tsx";
import { loadingModel, signed, type MetricModel } from "../metric/model.ts";
import { useLoad } from "../metric/useLoad.ts";
import { getMuscleSeries, getTrainingSeries, musclesPath, peekSeries, trainingPath, type MuscleSeries, type TrainingPoint, type TrainingSeries } from "../api.ts";
import { bucketLabel, type Bucket } from "../range.ts";
import { metricPath, type MetricDef } from "../metrics.ts";
import { avg, fmt, perLabel, present, rangeProps, toPoints, usePeriod, type Period } from "./shared.ts";
import Picker from "./Picker.tsx";
import {t} from "../../../i18n/index.ts";

function useTraining(p: Period) {
    const path = trainingPath(p.from, p.today, p.bucket);
    return useLoad(path, () => getTrainingSeries(p.from, p.today, p.bucket), () => peekSeries<TrainingSeries>(path));
}

const UNITS = { workout: [t("workout"), t("workouts")], session: [t("session"), t("sessions")], day: [t("day"), t("days")], set: [t("set"), t("sets")] };
const unitOf = (n: number, unit: keyof typeof UNITS) => UNITS[unit][Math.round(n) === 1 ? 0 : 1];

/** A bar chart of one training figure per bucket, with the average on top and the total beside it. */
function countModel(data: TrainingSeries | undefined, loading: boolean, error: string | null, bucket: Bucket, o: {
    pick: (p: TrainingPoint) => number;
    format: (v: number) => string;
    unit: (v: number) => string;
    seriesLabel: string;
    target?: number | null;
    empty: string;
    facts: (pts: TrainingPoint[]) => { label: string; value: string }[];
    row: (p: TrainingPoint) => { value: string; sub?: string };
}): MetricModel {
    if (!data) return { ...loadingModel(bucket), loading, error };
    const pts = data.points;
    const values = pts.map(o.pick);
    const total = values.reduce((a, b) => a + b, 0);
    const mean = values.length ? total / values.length : 0;
    return {
        loading: false, error, bucket,
        empty: total === 0 ? o.empty : null,
        starts: pts.map(p => p.start),
        points: toPoints(pts.map(p => p.start), { v: values }),
        series: [{ key: "v", label: o.seriesLabel, kind: "bars", color: "var(--chart-1)" }],
        target: o.target ?? null,
        fromZero: true,
        summary: { label: perLabel(bucket), value: o.format(mean), unit: o.unit(mean), diff: { label: t("Total"), value: `${o.format(total)} ${o.unit(total)}`, tone: "neutral" } },
        pointHeadline: i => ({ value: o.format(values[i]), unit: o.unit(values[i]) }),
        legend: [
            { label: o.seriesLabel, color: "var(--chart-1)", kind: "bar" },
            ...(o.target != null ? [{ label: t("Goal"), color: "var(--chart-target)", kind: "target" as const, note: t("Your workout days per week") }] : []),
        ],
        facts: o.facts(pts),
        rows: [...pts].reverse().filter(p => o.pick(p) > 0).map(p => ({ key: p.start, label: bucketLabel(p.start, bucket), ...o.row(p) })),
    };
}

export function WorkoutsMetric({ def }: { def: MetricDef }) {
    const p = usePeriod(def);
    const { data, loading, error } = useTraining(p);
    const model = useMemo(() => {
        const goal = data?.weeklyGoal || null;
        return countModel(data, loading, error, p.bucket, {
            pick: x => x.workouts, format: v => fmt(v, v % 1 ? 1 : 0), unit: v => unitOf(v, "workout"), seriesLabel: "Workouts",
            target: p.bucket === "Week" ? goal : null,
            empty: t("No workouts in this period yet."),
            facts: pts => {
                const weeks = pts.filter(x => x.workouts > 0);
                const best = pts.reduce<TrainingPoint | null>((b, x) => (!b || x.workouts > b.workouts ? x : b), null);
                return [
                    { label: t("Training days"), value: fmt(pts.reduce((a, x) => a + x.activeDays, 0)) },
                    ...(goal && p.bucket === "Week" ? [{ label: t("Weeks at goal"), value: `${pts.filter(x => x.activeDays >= goal).length}/${pts.length}` }] : []),
                    { label: t("Busiest {value}", { value: p.bucket.toLowerCase() }), value: best && best.workouts ? `${best.workouts} · ${bucketLabel(best.start, p.bucket).replace(t("Week of "), "")}` : "–" },
                    { label: t("Sets per workout"), value: weeks.length ? fmt(pts.reduce((a, x) => a + x.sets, 0) / Math.max(1, pts.reduce((a, x) => a + x.workouts, 0)), 1) : "–" },
                ];
            },
            row: x => ({ value: `${x.workouts} ${unitOf(x.workouts, "workout")}`, sub: t("{activeDays} {value} · {sets} sets", { activeDays: x.activeDays, value: unitOf(x.activeDays, "day"), sets: x.sets }) }),
        });
    }, [data, loading, error, p.bucket]);
    return <MetricPage title={def.title} model={model} {...rangeProps(p)} />;
}

export function EffortMetric({ def }: { def: MetricDef }) {
    const p = usePeriod(def);
    const { data, loading, error } = useTraining(p);
    const model = useMemo((): MetricModel => {
        if (!data) return { ...loadingModel(p.bucket), loading, error };
        const pts = data.points;
        const values = pts.map(x => x.avgRir ?? null);
        const have = present(values);
        const first = have[0], last = have[have.length - 1];
        const mean = avg(have);
        return {
            loading: false, error, bucket: p.bucket,
            empty: have.length ? null : t("Log reps in reserve (RIR) or rate your workouts to see how hard you train."),
            starts: pts.map(x => x.start),
            points: toPoints(pts.map(x => x.start), { rir: values }),
            series: [{ key: "rir", label: t("Average RIR"), kind: "line", color: "var(--chart-1)" }],
            fromZero: true,
            summary: {
                label: t("Average RIR"), value: mean == null ? "–" : fmt(mean, 1), unit: t("reps"),
                diff: have.length > 1 ? { label: t("Difference"), value: signed(last - first), tone: "neutral" } : null,
            },
            pointHeadline: i => ({ value: values[i] == null ? "–" : fmt(values[i]!, 1), unit: "RIR" }),
            legend: [{ label: t("Average reps in reserve"), color: "var(--chart-1)", kind: "line", note: t("How many more reps you could have done; 0 is failure. A workout without RIR counts with its rating: 10 minus the effort.") }],
            facts: have.length ? [
                { label: t("Hardest"), value: fmt(Math.min(...have), 1) },
                { label: t("Easiest"), value: fmt(Math.max(...have), 1) },
            ] : [],
            rows: [...pts].reverse().filter(x => x.avgRir != null).map(x => ({ key: x.start, label: bucketLabel(x.start, p.bucket), value: `${fmt(x.avgRir!, 1)} RIR`, sub: t("{sets} sets", { sets: x.sets }) })),
        };
    }, [data, loading, error, p.bucket]);
    return <MetricPage title={def.title} model={model} {...rangeProps(p)} />;
}

/** Half sets happen; whole ones stay whole. */
const setCount = (n: number) => fmt(n, Number.isInteger(n) ? 0 : 1);

export function MusclesMetric({ def }: { def: MetricDef }) {
    const p = usePeriod(def);
    const { id } = useParams();
    const path = musclesPath(id ?? null, p.from, p.today, p.bucket);
    const { data, loading, error } = useLoad(path, () => getMuscleSeries(id ?? null, p.from, p.today, p.bucket), () => peekSeries<MuscleSeries>(path));

    const model = useMemo((): MetricModel => {
        if (!data) return { ...loadingModel(p.bucket), loading, error };
        const pts = data.points;
        const values = pts.map(x => x.sets);
        const total = values.reduce((a, b) => a + b, 0);
        const mean = values.length ? total / values.length : 0;
        const selected = data.muscles.find(m => m.muscle === data.selected);
        return {
            loading: false, error, bucket: p.bucket,
            empty: total ? null : t("No working sets for this area in this period."),
            starts: pts.map(x => x.start),
            points: toPoints(pts.map(x => x.start), { sets: values }),
            series: [{ key: "sets", label: t("Working sets"), kind: "bars", color: "var(--chart-1)" }],
            target: p.bucket === "Week" ? 10 : null,
            fromZero: true,
            summary: { label: perLabel(p.bucket), value: fmt(p.bucket === "Week" && selected ? selected.setsPerWeek : mean, 1), unit: t("sets"), diff: { label: t("Total"), value: t("{total} sets", { total: setCount(total) }), tone: "neutral" } },
            pointHeadline: i => ({ value: setCount(values[i]), unit: unitOf(values[i], "set") }),
            legend: [
                { label: t("Working sets"), color: "var(--chart-1)", kind: "bar", note: t("A set counts 1 for the area an exercise mainly trains and half where it helps. Warm-ups don't count.") },
                ...(p.bucket === "Week" ? [{ label: t("10 sets a week"), color: "var(--chart-target)", kind: "target" as const, note: t("A common minimum for growth.") }] : []),
            ],
            facts: [
                { label: t("Sets per week"), value: selected ? fmt(selected.setsPerWeek, 1) : "–" },
                ...data.muscles.filter(m => m.muscle !== data.selected).slice(0, 3).map(m => ({ label: m.muscle, value: t("{value} / week", { value: fmt(m.setsPerWeek, 1) }) })),
            ],
            rows: [...pts].reverse().filter(x => x.sets > 0).map(x => ({ key: x.start, label: bucketLabel(x.start, p.bucket), value: `${setCount(x.sets)} ${unitOf(x.sets, "set")}` })),
        };
    }, [data, loading, error, p.bucket]);

    return (
        <MetricPage title={data?.selected ?? def.title} model={model} {...rangeProps(p)}
            picker={data ? (
                <Picker base={metricPath("muscles")} selected={data.selected ?? null} allLabel={t("All areas")} chips={8}
                    items={data.muscles.map(m => ({ id: m.muscle, name: m.muscle, meta: t("{value} sets a week", { value: fmt(m.setsPerWeek, 1) }) }))} />
            ) : null} />
    );
}
