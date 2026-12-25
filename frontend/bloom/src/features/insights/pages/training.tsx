import { useMemo } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import Segmented from "../../../components/general/Segmented.tsx";
import MetricPage from "../metric/MetricPage.tsx";
import { loadingModel, signed, toneOf, type MetricModel } from "../metric/model.ts";
import { useLoad } from "../metric/useLoad.ts";
import {
    getLiftSeries, getMuscleSeries, getTrainingSeries, liftsPath, musclesPath, peekSeries, trainingPath,
    type LiftSeries, type MuscleSeries, type TrainingPoint, type TrainingSeries,
} from "../api.ts";
import { bucketize, bucketLabel, type Bucket } from "../range.ts";
import { metricPath, type MetricDef } from "../metrics.ts";
import { avg, dayLabel, fmt, per, perLabel, present, rangeProps, toPoints, usePeriod, type Period } from "./shared.ts";
import Picker from "./Picker.tsx";
import BodyweightNote from "../components/BodyweightNote.tsx";
import InsightNotes from "../components/InsightNotes.tsx";
import { usePreferences } from "../../../context/PreferencesContext.tsx";
import { getLiftPrediction } from "../../predictions/api.ts";
import { kgRange, liftNote, projectionPoints } from "../../predictions/predictionText.ts";
import {t} from "../../../i18n/index.ts";

function useTraining(p: Period) {
    const path = trainingPath(p.from, p.today, p.bucket);
    return useLoad(path, () => getTrainingSeries(p.from, p.today, p.bucket), () => peekSeries<TrainingSeries>(path));
}

const UNITS = { workout: [t("workout"), t("workouts")], session: [t("session"), t("sessions")], day: [t("day"), t("days")], set: [t("set"), t("sets")] };
const unitOf = (n: number, unit: keyof typeof UNITS) => UNITS[unit][Math.round(n) === 1 ? 0 : 1];
const tonnes = (kg: number) => (kg >= 10_000 ? `${fmt(kg / 1000, 1)} t` : `${fmt(kg)} kg`);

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
                    ...(goal && p.bucket === "Week" ? [{ label: t("Weeks at goal"), value: t("{count} of {count2}", { count: pts.filter(x => x.activeDays >= goal).length, count2: pts.length }) }] : []),
                    { label: t("Busiest {value}", { value: p.bucket.toLowerCase() }), value: best && best.workouts ? `${best.workouts} · ${bucketLabel(best.start, p.bucket).replace(t("Week of "), "")}` : "–" },
                    { label: t("Sets per workout"), value: weeks.length ? fmt(pts.reduce((a, x) => a + x.sets, 0) / Math.max(1, pts.reduce((a, x) => a + x.workouts, 0)), 1) : "–" },
                ];
            },
            row: x => ({ value: `${x.workouts} ${unitOf(x.workouts, "workout")}`, sub: t("{activeDays} {value} · {sets} sets", { activeDays: x.activeDays, value: unitOf(x.activeDays, "day"), sets: x.sets }) }),
        });
    }, [data, loading, error, p.bucket]);
    return <MetricPage title={def.title} model={model} {...rangeProps(p)} />;
}

export function VolumeMetric({ def }: { def: MetricDef }) {
    const p = usePeriod(def);
    const { data, loading, error } = useTraining(p);
    const model = useMemo(() => countModel(data, loading, error, p.bucket, {
        pick: x => x.volumeKg, format: v => (v >= 10_000 ? fmt(v / 1000, 1) : fmt(v)), unit: v => (v >= 10_000 ? "t" : "kg"), seriesLabel: "Volume",
        empty: t("No weighted sets in this period yet."),
        facts: pts => {
            const workouts = pts.reduce((a, x) => a + x.workouts, 0);
            const total = pts.reduce((a, x) => a + x.volumeKg, 0);
            const best = pts.reduce<TrainingPoint | null>((b, x) => (!b || x.volumeKg > b.volumeKg ? x : b), null);
            return [
                { label: t("Per workout"), value: workouts ? tonnes(total / workouts) : "–" },
                { label: t("Working sets"), value: fmt(pts.reduce((a, x) => a + x.sets, 0)) },
                { label: t("Biggest {value}", { value: p.bucket.toLowerCase() }), value: best?.volumeKg ? tonnes(best.volumeKg) : "–" },
                { label: t("Workouts"), value: fmt(workouts) },
            ];
        },
        row: x => ({ value: tonnes(x.volumeKg), sub: t("{sets} sets · {workouts} {value}", { sets: x.sets, workouts: x.workouts, value: unitOf(x.workouts, "workout") }) }),
    }), [data, loading, error, p.bucket]);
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
            empty: have.length ? null : t("Log reps in reserve (RIR) on your sets to see how hard you train."),
            starts: pts.map(x => x.start),
            points: toPoints(pts.map(x => x.start), { rir: values }),
            series: [{ key: "rir", label: t("Average RIR"), kind: "line", color: "var(--chart-1)" }],
            fromZero: true,
            summary: {
                label: t("Average RIR"), value: mean == null ? "–" : fmt(mean, 1), unit: t("reps"),
                diff: have.length > 1 ? { label: t("Difference"), value: signed(last - first), tone: "neutral" } : null,
            },
            pointHeadline: i => ({ value: values[i] == null ? "–" : fmt(values[i]!, 1), unit: "RIR" }),
            legend: [{ label: t("Average reps in reserve"), color: "var(--chart-1)", kind: "line", note: t("How many more reps you could have done; 0 is failure.") }],
            facts: have.length ? [
                { label: t("Hardest"), value: fmt(Math.min(...have), 1) },
                { label: t("Easiest"), value: fmt(Math.max(...have), 1) },
            ] : [],
            rows: [...pts].reverse().filter(x => x.avgRir != null).map(x => ({ key: x.start, label: bucketLabel(x.start, p.bucket), value: `${fmt(x.avgRir!, 1)} RIR`, sub: t("{sets} sets", { sets: x.sets }) })),
        };
    }, [data, loading, error, p.bucket]);
    return <MetricPage title={def.title} model={model} {...rangeProps(p)} />;
}

type LiftShow = "e1rm" | "heaviest";
const LIFT_SHOWS: { value: LiftShow; label: string }[] = [{ value: "heaviest", label: "PR" }, { value: "e1rm", label: t("Est. 1RM") }];

export function LiftsMetric({ def }: { def: MetricDef }) {
    const p = usePeriod(def);
    const { id } = useParams();
    // PR (the most you actually lifted, at any reps) first, or Est. 1RM (what you could lift once).
    const [params, setParams] = useSearchParams();
    const show: LiftShow = params.get("show") === "e1rm" ? "e1rm" : "heaviest";
    const setShow = (s: LiftShow) => setParams(prev => { const n = new URLSearchParams(prev); n.set("show", s); return n; }, { replace: true });
    const path = liftsPath(id ?? null, p.from, p.today);
    const { data, loading, error } = useLoad(path, () => getLiftSeries(id ?? null, p.from, p.today), () => peekSeries<LiftSeries>(path));
    const predictions = usePreferences().preferences.feedback.predictions;
    const lift = data?.selected ?? null;
    const prediction = useLoad(predictions && lift ? `prediction:${lift}` : null, () => getLiftPrediction(lift!)).data;

    const model = useMemo((): MetricModel => {
        if (!data) return { ...loadingModel(p.bucket), loading, error };
        const sessions = data.sessions;
        const best = bucketize(sessions, s => s.date, s => s.e1rmKg, data.from, data.to, p.bucket, vs => Math.max(...vs));
        const records = bucketize(sessions.filter(s => s.isRecord), s => s.date, s => s.e1rmKg, data.from, data.to, p.bucket, vs => Math.max(...vs));
        // Only a window ending today runs on into the future.
        const projected = prediction && p.today === p.realToday ? projectionPoints(prediction, p.today, p.bucket, p.range) : [];
        // The projection starts in the last bucket and runs on past it.
        const past = best.map(b => b.start);
        const starts = [...past, ...projected.map(x => x.start).filter(s => s > past[past.length - 1])];
        const dayAt = new Map(projected.map(x => [x.start, x.day]));
        const ahead = starts.map(s => dayAt.get(s) ?? null);
        const first = sessions[0], last = sessions[sessions.length - 1];
        const top = sessions.reduce<typeof first | null>((b, s) => (!b || s.e1rmKg > b.e1rmKg ? s : b), null);
        const heaviest = sessions.reduce<typeof first | null>((b, s) => (!b || s.heaviestKg > b.heaviestKg ? s : b), null);
        if (show === "heaviest") {
            // A new heaviest: more weight than every session before it in this period.
            let running = -Infinity;
            const newHeaviest = new Set<string>();
            for (const s of sessions) if (s.heaviestKg > running) { running = s.heaviestKg; newHeaviest.add(s.workoutId); }
            const most = bucketize(sessions, s => s.date, s => s.heaviestKg, data.from, data.to, p.bucket, vs => Math.max(...vs));
            const prs = bucketize(sessions.filter(s => newHeaviest.has(s.workoutId)), s => s.date, s => s.heaviestKg, data.from, data.to, p.bucket, vs => Math.max(...vs));
            const repsAt = (i: number) => {
                const b = most[i];
                if (b?.value == null) return null;
                const end = most[i + 1]?.start;
                const s = sessions.find(x => x.heaviestKg === b.value && x.date >= b.start && (!end || x.date < end));
                return s?.repsAtHeaviest ?? null;
            };
            return {
                loading: false, error, bucket: p.bucket,
                empty: sessions.length ? null : data.lifts.length ? t("No sessions of this lift in this period.") : t("Log a weighted lift to see your heaviest sets."),
                starts: most.map(b => b.start),
                points: toPoints(most.map(b => b.start), { kg: most.map(b => b.value), pr: prs.map(b => b.value) }),
                series: [
                    { key: "kg", label: t("Heaviest set"), kind: "line", color: "var(--chart-1)" },
                    { key: "pr", label: t("New PR"), kind: "dots", color: "var(--chart-2)" },
                ],
                summary: {
                    label: t("PR"), value: heaviest ? fmt(heaviest.heaviestKg, 1) : "–", unit: heaviest ? `kg × ${heaviest.repsAtHeaviest}` : "kg",
                    diff: sessions.length > 1 ? { label: t("Difference"), value: `${signed(last.heaviestKg - first.heaviestKg)} kg`, tone: toneOf(last.heaviestKg - first.heaviestKg, true) } : null,
                },
                pointHeadline: i => {
                    const v = most[i]?.value, reps = repsAt(i);
                    return { value: v == null ? "–" : fmt(v, 1), unit: reps ? `kg × ${reps}` : "kg" };
                },
                legend: [
                    { label: t("Heaviest set"), color: "var(--chart-1)", kind: "line", note: t("The most weight you lifted {period}, at any number of reps.", { period: p.bucket === "Day" ? t("per session") : per(p.bucket) }) },
                    { label: t("New PR"), color: "var(--chart-2)", kind: "dot", note: t("More weight than every session before it in this period.") },
                ],
                facts: [
                    { label: t("Heaviest set"), value: heaviest ? `${fmt(heaviest.heaviestKg, 1)} kg × ${heaviest.repsAtHeaviest}` : "–" },
                    { label: t("Best est. 1RM"), value: top ? `${fmt(top.e1rmKg, 1)} kg` : "–" },
                    { label: t("Sessions"), value: fmt(sessions.length) },
                    { label: t("New PRs"), value: fmt(newHeaviest.size) },
                ],
                rows: [...sessions].reverse().map(s => ({
                    key: s.workoutId, label: dayLabel(s.date), value: `${fmt(s.heaviestKg, 1)} kg × ${s.repsAtHeaviest}`,
                    sub: [t("Est. 1RM {value} kg", { value: fmt(s.e1rmKg, 1) }), (s.sets === 1 ? t("{count} set", { count: s.sets }) : t("{count} sets", { count: s.sets })), newHeaviest.has(s.workoutId) ? t("New PR") : ""].filter(Boolean).join(" · "),
                })),
            };
        }
        return {
            loading: false, error, bucket: p.bucket,
            empty: sessions.length ? null : data.lifts.length ? t("No sessions of this lift in this period.") : t("Log a weighted lift to see its estimated 1RM."),
            starts,
            points: toPoints(starts, {
                e1rm: best.map(b => b.value), pr: records.map(b => b.value),
                ...(prediction ? { ahead: ahead.map(d => d?.kg ?? null), low: ahead.map(d => d?.lowKg ?? null), high: ahead.map(d => d?.highKg ?? null) } : {}),
            }),
            series: [
                ...(prediction ? [{ key: "ahead", label: t("Projection"), kind: "line" as const, color: "var(--chart-1)", dashed: true, band: ["low", "high"] as [string, string] }] : []),
                { key: "e1rm", label: t("Estimated 1RM"), kind: "line", color: "var(--chart-1)" },
                { key: "pr", label: t("Record"), kind: "dots", color: "var(--chart-2)" },
            ],
            summary: {
                label: t("Est. 1RM"), value: last ? fmt(last.e1rmKg, 1) : "–", unit: "kg",
                diff: sessions.length > 1 ? { label: t("Difference"), value: `${signed(last.e1rmKg - first.e1rmKg)} kg`, tone: toneOf(last.e1rmKg - first.e1rmKg, true) } : null,
            },
            pointHeadline: i => {
                const value = best[i]?.value, day = ahead[i];
                if (value == null && day) return { value: fmt(day.kg, 1), unit: "kg", diff: { label: t("Likely range"), value: kgRange(day), tone: "neutral" } };
                return { value: value == null ? "–" : fmt(value, 1), unit: "kg" };
            },
            legend: [
                { label: t("Estimated 1RM"), color: "var(--chart-1)", kind: "line", note: t("The best set's estimate {period}, from weight, reps and reps in reserve.", { period: p.bucket === "Day" ? t("per session") : per(p.bucket) }) },
                { label: t("Record"), color: "var(--chart-2)", kind: "dot", note: t("Higher than every session before it.") },
                ...(prediction ? [{ label: t("Projection"), color: "var(--chart-1)", kind: "target" as const, note: liftNote(prediction) }] : []),
            ],
            facts: [
                { label: t("Best est. 1RM"), value: top ? `${fmt(top.e1rmKg, 1)} kg` : "–" },
                { label: t("Heaviest set"), value: heaviest ? `${fmt(heaviest.heaviestKg, 1)} kg × ${heaviest.repsAtHeaviest}` : "–" },
                { label: t("Sessions"), value: fmt(sessions.length) },
                { label: t("Records"), value: fmt(sessions.filter(s => s.isRecord).length) },
                ...(prediction ? [{ label: t("In 12 weeks"), value: kgRange(prediction.days[prediction.days.length - 1]) }] : []),
                ...(prediction?.typicalErrorKg != null ? [{ label: t("Typical error"), value: `±${fmt(prediction.typicalErrorKg, 1)} kg` }] : []),
            ],
            rows: [...sessions].reverse().map(s => ({
                key: s.workoutId, label: dayLabel(s.date), value: `${fmt(s.e1rmKg, 1)} kg`,
                sub: [`${fmt(s.heaviestKg, 1)} kg × ${s.repsAtHeaviest}`, (s.sets === 1 ? t("{count} set", { count: s.sets }) : t("{count} sets", { count: s.sets })), s.isRecord ? t("Record") : ""].filter(Boolean).join(" · "),
            })),
        };
    }, [data, loading, error, prediction, p.bucket, p.range, p.today, p.realToday, show]);

    const name = data?.lifts.find(l => l.exerciseId === data.selected)?.name;
    return (
        <MetricPage title={name ?? def.title} model={model} {...rangeProps(p)}
            controls={<Segmented label={t("Show")} size="sm" fill options={LIFT_SHOWS} value={show} onChange={v => setShow(v as LiftShow)} />}
            picker={data && data.lifts.length > 0 ? (
                <Picker base={metricPath("lifts")} selected={data.selected ?? null} allLabel={t("All lifts")}
                    items={data.lifts.map(l => ({
                        id: l.exerciseId, name: l.name, meta: `${l.sessions} ${unitOf(l.sessions, "session")} · ${fmt(l.currentE1rmKg, 1)} kg`,
                        spark: l.spark, change: l.changePct == null ? null : { text: `${signed(l.changePct, 0)}%`, tone: toneOf(l.changePct, true) },
                    }))} />
            ) : null}
            insights={<InsightNotes page="lifts" outcomes={["Strength", "Volume"]} max={2} reach daysNeeded />}>
            <BodyweightNote exerciseId={lift} />
        </MetricPage>
    );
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
