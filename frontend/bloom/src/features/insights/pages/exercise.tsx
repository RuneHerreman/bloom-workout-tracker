import { useMemo } from "react";
import { Navigate, useParams, useSearchParams } from "react-router-dom";
import Segmented from "../../../components/general/Segmented.tsx";
import { usePreferences } from "../../../context/PreferencesContext.tsx";
import { formatPaceMinKm } from "../../activity/activityData.ts";
import { getLiftPrediction } from "../../predictions/api.ts";
import {
    exercisesPath, getExerciseSeries, getLiftSeries, liftsPath, peekSeries,
    type ExerciseAmount, type ExerciseMeasure, type ExercisePoint, type ExerciseSession, type GetExerciseSeriesOutput, type LiftSeries,
} from "../api.ts";
import { LiftLevel } from "../../levels/Levels.tsx";
import BodyweightNote from "../components/BodyweightNote.tsx";
import InsightNotes from "../components/InsightNotes.tsx";
import MetricPage from "../metric/MetricPage.tsx";
import { loadingModel, type MetricModel } from "../metric/model.ts";
import { useLoad } from "../metric/useLoad.ts";
import { bucketLabel, bucketStart } from "../range.ts";
import { metricPath, type MetricDef } from "../metrics.ts";
import { liftModel } from "./liftModel.ts";
import { dayLabel, fmt, per, perLabel, rangeProps, toPoints, usePeriod, type Period } from "./shared.ts";
import ExercisePicker from "./ExercisePicker.tsx";
import { inPart, liftInstead, PARTS, partOf, TOTALS, type Part } from "./exerciseChoice.ts";
import { t, tn } from "../../../i18n/index.ts";

type Amount = "volume" | "sets" | "distance" | "time" | "pace" | "count";
type View = Amount | "heaviest" | "e1rm";

const VIEWS: Record<ExerciseMeasure, { value: View; label: string }[]> = {
    Strength: [{ value: "volume", label: t("Volume") }, { value: "sets", label: t("Sets") }, { value: "heaviest", label: "PR" }, { value: "e1rm", label: t("Est. 1RM") }],
    Cardio: [{ value: "distance", label: t("Distance") }, { value: "time", label: t("Time") }, { value: "pace", label: t("Pace") }, { value: "count", label: t("Count") }],
};

const duration = (min: number) => (min >= 60 ? `${Math.floor(min / 60)}h ${String(Math.round(min % 60)).padStart(2, "0")}m` : `${Math.round(min)} min`);
const pace = (sec: number | null) => (sec == null ? "–" : formatPaceMinKm(sec / 60));

/** How each amount is read off, written and named. */
const AMOUNTS: Record<Amount, { of: (a: ExerciseAmount) => number | null; text: (v: number) => string; unit: (v: number) => string | undefined }> = {
    volume: { of: a => a.volumeKg, text: v => (v >= 10_000 ? fmt(v / 1000, 1) : fmt(v)), unit: v => (v >= 10_000 ? "t" : "kg") },
    sets: { of: a => a.sets, text: v => fmt(v, v % 1 ? 1 : 0), unit: v => (v === 1 ? t("set") : t("sets")) },
    distance: { of: a => a.distanceKm, text: v => fmt(v, 1), unit: () => "km" },
    time: { of: a => a.minutes, text: duration, unit: () => undefined },
    pace: { of: a => (a.paceSecPerKm == null ? null : a.paceSecPerKm / 60), text: formatPaceMinKm, unit: () => "/km" },
    count: { of: a => a.sessions, text: v => fmt(v, v % 1 ? 1 : 0), unit: v => (v === 1 ? t("session") : t("sessions")) },
};

const write = (view: Amount, v: number) => [AMOUNTS[view].text(v), AMOUNTS[view].unit(v)].filter(Boolean).join(" ");
const sum = <T,>(items: T[], of: (item: T) => number) => items.reduce((total, i) => total + of(i), 0);
const sessionAmount = (s: ExerciseSession): ExerciseAmount => ({ ...s, sessions: 1 });

/** The week with the most of it, whatever the graph is averaged over. */
function biggestWeek(sessions: ExerciseSession[], of: (s: ExerciseSession) => number) {
    const weeks = new Map<string, number>();
    for (const s of sessions) { const w = bucketStart(s.date, "Week"); weeks.set(w, (weeks.get(w) ?? 0) + of(s)); }
    return [...weeks].reduce<{ start: string; value: number } | null>((b, [start, value]) => (value > (b?.value ?? 0) ? { start, value } : b), null);
}

function amountModel(data: GetExerciseSeriesOutput | undefined, loading: boolean, error: string | null, p: Period, view: Amount, part: Part): MetricModel {
    if (!data) return { ...loadingModel(p.bucket), loading, error };
    // Cardio is orange, as in the calendar; strength green. The soft shade is only for everyday on top of training: alone it is full.
    const [full, soft] = data.measure === "Cardio" ? ["var(--chart-2)", "var(--chart-2-soft)"] : ["var(--chart-1)", "var(--chart-1-soft)"];
    const a = AMOUNTS[view], label = Object.values(VIEWS).flat().find(v => v.value === view)!.label;
    const starts = data.points.map(x => x.start);
    const at = (which: Part) => data.points.map((x: ExercisePoint) => a.of(x[which]));
    const values = at(part);
    const sessions = data.sessions.filter(s => inPart(s.kind, part));
    const isPace = view === "pace", split = part === "all" && data.hasEveryday && !isPace;
    const [training, everyday] = [at("training"), at("everyday")];
    const total = sum(values, v => v ?? 0);
    const paced = sessions.filter(s => s.paceSecPerKm != null);
    const avgPace = paced.length ? sum(paced, s => s.minutes) * 60 / sum(paced, s => s.distanceKm) : null;
    const mean = isPace ? (avgPace == null ? null : avgPace / 60) : values.length ? total / values.length : null;
    const item = data.exercises.find(e => e.exerciseId === data.selected);
    const names = new Map(data.exercises.map(e => [e.exerciseId, e.name]));
    const cardio = data.measure === "Cardio";
    // Longest and biggest go by distance (volume), and by time where that is what's shown or all there is.
    const byTime = cardio && (view === "time" || !sessions.some(s => s.distanceKm));
    const size: Amount = cardio ? (byTime ? "time" : "distance") : "volume";
    const sizeOf = (s: ExerciseSession) => AMOUNTS[size].of(sessionAmount(s)) ?? 0;
    const most = sessions.reduce<ExerciseSession | null>((b, s) => (!b || sizeOf(s) > sizeOf(b) ? s : b), null);
    const week = biggestWeek(sessions, sizeOf);
    const nothing = !sessions.length
        ? item && !item.sessions ? t("Nothing in this period. The last time was {date}: try a longer range.", { date: dayLabel(item.lastDay) }) : t("Nothing logged in this period. Try a longer range.")
        : isPace && !paced.length ? t("Log distance and time to see your pace.")
        : !total && !isPace ? t("Nothing to count here: these sessions have no {value}.", { value: label.toLowerCase() }) : null;
    return {
        loading: false, error, bucket: p.bucket, empty: nothing, starts,
        axis: view === "volume" ? "weight" : undefined,
        points: toPoints(starts, split ? { training, everyday } : { v: values }),
        series: split ? [
            { key: "training", label: t("Training"), kind: "bars", color: full, stack: "kind" },
            { key: "everyday", label: t("Everyday"), kind: "bars", color: soft, stack: "kind" },
        ] : [{ key: "v", label, kind: isPace ? "line" : "bars", color: full }],
        invert: isPace, fromZero: !isPace,
        summary: {
            label: isPace ? t("Average pace") : perLabel(p.bucket), value: mean == null ? "–" : a.text(mean), unit: mean == null ? undefined : a.unit(mean),
            diff: isPace ? null : { label: t("Total"), value: write(view, total), tone: "neutral" },
        },
        pointHeadline: i => ({
            value: values[i] == null ? "–" : a.text(values[i]!), unit: values[i] == null ? undefined : a.unit(values[i]!),
            diff: split && everyday[i] ? { label: t("Training + everyday"), value: `${a.text(training[i] ?? 0)} + ${write(view, everyday[i]!)}`, tone: "neutral" } : null,
        }),
        legend: split
            ? [{ label: t("Training"), color: full, kind: "bar" }, { label: t("Everyday"), color: soft, kind: "bar" }]
            : [{ label: part === "all" ? label : PARTS.find(x => x.value === part)!.label, color: full, kind: isPace ? "line" : "bar",
                note: isPace ? t("Time over distance {value}; faster is higher.", { value: per(p.bucket) }) : t("Summed {value}.", { value: per(p.bucket) }) }],
        facts: !sessions.length ? [] : [
            { label: t("Sessions"), value: fmt(new Set(sessions.map(s => s.workoutId)).size) },
            { label: cardio ? t("Longest") : t("Biggest session"), value: most && sizeOf(most) ? write(size, sizeOf(most)) : "–" },
            { label: t("Biggest week"), value: week ? `${write(size, week.value)} · ${bucketLabel(week.start, "Week").replace(t("Week of "), "")}` : "–" },
            cardio ? { label: t("Average pace"), value: avgPace == null ? "–" : `${pace(avgPace)} /km` } : { label: t("Working sets"), value: fmt(sum(sessions, s => s.sets)) },
        ],
        rows: sessions.map(s => ({
            key: `${s.workoutId}-${s.exerciseId}`, date: s.date, label: dayLabel(s.date),
            value: s.distanceKm ? `${fmt(s.distanceKm, 1)} km` : s.minutes ? duration(s.minutes) : s.volumeKg ? write("volume", s.volumeKg) : write("sets", s.sets),
            sub: [data.selected ? null : names.get(s.exerciseId), s.distanceKm && s.minutes ? duration(s.minutes) : null, s.paceSecPerKm ? `${pace(s.paceSecPerKm)} /km` : null,
                s.volumeKg ? tn(s.sets, "{count} set", "{count} sets") : null, s.kind === "Everyday" ? t("Everyday") : null].filter(Boolean).join(" · "),
        })),
    };
}

/**
 * One exercise, or all strength or all cardio (#393): how much of it (volume, sets, distance, time, count), how fast, and
 * for a lift the PR and the estimated 1RM, which only ever use training.
 */
export function ExerciseMetric({ def }: { def: MetricDef }) {
    const p = usePeriod(def);
    const { id } = useParams();
    const [params, setParams] = useSearchParams();
    const { feedback } = usePreferences().preferences;
    const total = TOTALS.find(x => x.id === id);
    const exerciseId = total ? null : id ?? null;
    const path = exercisesPath(exerciseId, total?.measure ?? null, p.from, p.today, p.bucket);
    const { data, loading, error } = useLoad(path, () => getExerciseSeries(exerciseId, total?.measure ?? null, p.from, p.today, p.bucket), () => peekSeries<GetExerciseSeriesOutput>(path));

    const measure = data?.measure ?? total?.measure ?? "Strength";
    const views = VIEWS[measure].filter(v => data?.selected || (v.value !== "heaviest" && v.value !== "e1rm"));
    const view = views.find(v => v.value === params.get("show"))?.value ?? views[0].value;
    const lift = (view === "heaviest" || view === "e1rm") && data?.selected ? data.selected : null;
    const hasEveryday = !!data?.hasEveryday && !lift;
    const part = partOf(params, hasEveryday);
    const set = (key: string, value: string) => setParams(prev => { const n = new URLSearchParams(prev); n.set(key, value); return n; }, { replace: true });

    const liftPath = lift ? liftsPath(lift, p.from, p.today) : null;
    const lifts = useLoad(liftPath, () => getLiftSeries(lift!, p.from, p.today), () => peekSeries<LiftSeries>(liftPath!));
    const prediction = useLoad(feedback.predictions && view === "e1rm" && lift ? `prediction:${lift}` : null, () => getLiftPrediction(lift!)).data;
    const model = useMemo(() => (view === "heaviest" || view === "e1rm"
        ? liftModel(lifts.data, lifts.loading || loading, lifts.error ?? error, prediction, p, view)
        : amountModel(data, loading, error, p, view, part)), [data, loading, error, lifts.data, lifts.loading, lifts.error, prediction, p, view, part]);

    const lead = liftInstead(id, params, data);
    if (lead) return <Navigate to={{ pathname: metricPath("exercises", lead), search: params.toString() }} replace />;

    const name = total?.label ?? data?.exercises.find(e => e.exerciseId === data.selected)?.name;
    return (
        <MetricPage title={name ?? def.title} model={model} {...rangeProps(p)} metric={measure === "Cardio" ? "cardio" : "volume"} exerciseId={total ? null : data?.selected}
            level={view === "heaviest" && lift && name && <LiftLevel exerciseId={lift} name={name} />}
            controls={<Segmented label={t("Show")} tabs options={views} value={view} onChange={v => set("show", v)} />}
            picker={data && <ExercisePicker data={data} total={total?.id} kinds={hasEveryday} />}
            insights={measure === "Cardio" ? <InsightNotes page="cardio" outcomes={["RunningPace"]} max={2} reach />
                : <InsightNotes page="lifts" outcomes={["Strength", "Volume"]} max={2} reach daysNeeded />}>
            {measure === "Strength" && data?.selected && <BodyweightNote exerciseId={data.selected} />}
        </MetricPage>
    );
}
