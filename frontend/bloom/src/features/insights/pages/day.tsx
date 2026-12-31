// The 1D view of metrics that have something inside a day: meals, sets, readings, a track. The rest (one value a day)
// show their month up to that day, on their own page.

import type { ReactNode } from "react";
import { Navigate, useParams, useSearchParams } from "react-router-dom";
import { useFeature, usePreferences } from "../../../context/PreferencesContext.tsx";
import { getBody, peekBody } from "../../body/api.ts";
import { getFoodDay, getFoodDays } from "../../food/api.ts";
import { shiftDate } from "../../food/timeline.ts";
import { getLogs, getLogsOfEveryKind, peekLogs, peekLogsOfEveryKind, type LoggedSet, type LoggedWorkout } from "../../logbook/api.ts";
import type { ActivitySpan } from "../../../components/charts/ActivityRow.tsx";
import { dominantType, parseDuration } from "../../../utils/workoutUtils.ts";
import { peekExercises, searchExercises } from "../../exercises/api.ts";
import { getHealth, getHeartRateDay, getSleepNight, type SleepStageKind } from "../../health/api.ts";
import Hypnogram, { type HypnogramRow } from "../../../components/charts/Hypnogram.tsx";
import StageShare from "../../../components/charts/StageShare.tsx";
import { getRouteStreams } from "../../activity/api.ts";
import { formatPaceMinKm } from "../../activity/activityData.ts";
import { LB } from "../../export/bodyImport.ts";
import { weightTrend } from "../../../utils/bodyMath.ts";
import { exercisesPath, getExerciseSeries, peekSeries, type GetExerciseSeriesOutput } from "../api.ts";
import { getZones } from "../../zones/api.ts";
import { formatRange, zoneColourVar, zoneOf, ZONE_NAMES, zoneRanges } from "../../zones/zones.ts";
import { hasStages, toNights } from "../sleepStats.ts";
import MetricPage from "../metric/MetricPage.tsx";
import { useNightHeart } from "../overlay/useNightHeart.ts";
import { loadingModel, type DataRow, type MetricModel } from "../metric/model.ts";
import { useLoad } from "../metric/useLoad.ts";
import { toMs } from "../range.ts";
import { metricPath, type MetricDef } from "../metrics.ts";
import { dayLabel, fmt, rangeProps, usePeriod, type Period } from "./shared.ts";
import { averageEvery, DETAIL_S, extremesEvery, heartRateCloseUps, throughStandouts } from "./closeUps.ts";
import ExercisePicker from "./ExercisePicker.tsx";
import { inPart, liftInstead, partOf, TOTALS, type Part } from "./exerciseChoice.ts";
import { locale } from "../../../i18n/index.ts";
import {t} from "../../../i18n/index.ts";

/** A year back is enough to find the latest day to open on. */
const LOOK_BACK = 365;
const HIDDEN = "Hidden";

interface Mark {
    /** Under the axis; empty when the neighbour's label covers it. */
    tick: string;
    /** In the readout while this mark is picked. */
    label: string;
    values: Record<string, number | null>;
    value: string;
    unit?: string;
}

interface DayChart {
    marks: Mark[];
    series: MetricModel["series"];
    summary: MetricModel["summary"];
    legend: MetricModel["legend"];
    target?: number | null;
    fromZero?: boolean;
    invert?: boolean;
    hideValues?: boolean;
    empty: string;
    rows?: DataRow[];
    activities?: MetricModel["activities"];
    zoomStart?: MetricModel["zoomStart"];
    zoomStep?: number;
    closeUps?: MetricModel["closeUps"];
    moment?: MetricModel["moment"];
}

/** Marks side by side in order, not placed by date. */
function dayModel(day: string, c: DayChart): MetricModel {
    // At most about six labels, so they don't run into each other.
    const every = Math.ceil(c.marks.filter(m => m.tick).length / 6);
    let named = 0;
    const ticks = c.marks.flatMap((m, i) => (m.tick && named++ % every === 0 ? [{ t: i, label: m.tick }] : []));
    if (c.moment && ticks.length) ticks.push({ t: c.marks.length - 0.5, label: c.moment(c.marks.length) });
    return {
        loading: false, bucket: "Day", day,
        empty: c.marks.length ? null : c.empty,
        starts: c.marks.map(() => day),
        points: c.marks.map((m, i) => ({ t: i, values: m.values })),
        span: 1,
        ticks,
        series: c.series, target: c.target, fromZero: c.fromZero, invert: c.invert, hideValues: c.hideValues,
        activities: c.activities, zoomStart: c.zoomStart, zoomStep: c.zoomStep, closeUps: c.closeUps, moment: c.moment,
        summary: c.summary,
        pointHeadline: i => ({ label: c.marks[i].label, value: c.marks[i].value, unit: c.marks[i].unit }),
        legend: c.legend, facts: [],
        rows: c.rows ?? c.marks.map((m, i) => ({ key: String(i), label: m.label, value: `${m.value}${m.unit ? ` ${m.unit}` : ""}` })),
    };
}

/** The asked day, else the latest one with data. */
const pickDay = (p: Period, days: string[]) => p.day ?? days.reduce<string | null>((b, d) => (d <= p.realToday && (!b || d > b) ? d : b), null) ?? p.realToday;

const pending = (loading: boolean, error: string | null): MetricModel => ({ ...loadingModel("Day"), loading, error });

const localDate = (iso: string) => new Date(iso).toLocaleDateString("sv-SE");
const hhmm = (d: Date) => d.toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" });

// ── Food ─────────────────────────────────────────────────────────────────────

type FoodMetric = "calories" | "protein" | "protein-per-kg" | "macros";

const MACROS = [
    { key: "protein", label: t("Protein"), kcal: 4, color: "var(--macro-protein)", field: "proteinG" },
    { key: "fat", label: t("Fat"), kcal: 9, color: "var(--macro-fat)", field: "fatG" },
    { key: "carbs", label: t("Carbs"), kcal: 4, color: "var(--macro-carbs)", field: "carbsG" },
] as const;

/** Each entry in the order it was eaten, the bar being the day's total so far. */
function FoodDay({ def, metric }: { def: MetricDef; metric: FoodMetric }) {
    const p = usePeriod(def);
    const hide = usePreferences().preferences.privacy.hideSensitiveNumbers && metric === "calories";
    const from = shiftDate(p.realToday, -LOOK_BACK);
    const days = useLoad(`food-days:${from}`, () => getFoodDays(from, LOOK_BACK + 1));
    const day = pickDay(p, (days.data ?? []).filter(d => d.entries > 0).map(d => d.date));
    const food = useLoad(days.data ? `food-day:${day}` : null, () => getFoodDay(day));
    const body = useLoad(metric === "protein-per-kg" ? "body" : null, getBody, peekBody);

    let model = pending(days.loading || food.loading || body.loading, days.error ?? food.error ?? body.error);
    if (days.data && food.data && (metric !== "protein-per-kg" || body.data)) {
        const entries = [...food.data.entries].sort((a, b) => a.loggedAt.localeCompare(b.loggedAt));
        const targets = days.data.find(d => d.date === day)?.targets ?? null;
        // The trend at the last weigh-in on or before the day.
        const weighed = [...(body.data ?? [])].sort((a, b) => a.date.localeCompare(b.date));
        const trend = weightTrend(weighed.map(e => ({ day: Math.round(toMs(e.date) / 86_400_000), kg: e.weightKg })));
        const before = weighed.filter(e => e.date <= day).length;
        const kg = trend[Math.max(0, before - 1)];
        const per = metric === "protein-per-kg" ? (kg ? 1 / kg : 0) : 1;
        const field = metric === "calories" ? "kcal" : "proteinG";
        const unit = metric === "calories" ? "kcal" : metric === "protein-per-kg" ? "g/kg" : "g";
        const digits = metric === "protein-per-kg" ? 1 : 0;
        const f = (v: number) => (hide ? HIDDEN : fmt(v, digits));
        const totals = { proteinG: 0, fatG: 0, carbsG: 0, kcal: 0 };
        const macros = metric === "macros";
        const marks = entries.map((e): Mark => {
            for (const k of ["proteinG", "fatG", "carbsG", "kcal"] as const) totals[k] += e.nutrients[k];
            const at = hhmm(new Date(e.loggedAt));
            return {
                tick: at, label: `${at} · ${e.name}`,
                values: macros ? Object.fromEntries(MACROS.map(m => [m.key, totals[m.field] * m.kcal])) : { v: totals[field] * per },
                value: macros ? MACROS.map(m => fmt(totals[m.field])).join(" · ") : f(totals[field] * per),
                unit: macros ? t("g so far") : hide ? undefined : t("{unit} so far", { unit }),
            };
        });
        const target = macros || !targets ? null : (metric === "calories" ? targets.kcal : targets.proteinG) * per;
        const color = metric === "calories" ? "var(--chart-1)" : "var(--macro-protein)";
        model = dayModel(day, {
            marks,
            series: macros
                ? MACROS.map(m => ({ key: m.key, label: m.label, kind: "bars" as const, color: m.color, stack: "kcal" }))
                : [{ key: "v", label: def.title, kind: "bars", color }],
            target, fromZero: true, hideValues: hide,
            summary: {
                label: macros ? t("Total P · F · C") : t("Total"),
                value: macros ? MACROS.map(m => fmt(totals[m.field])).join(" · ") : f(totals[field] * per),
                unit: macros ? "g" : hide ? undefined : unit,
                diff: target ? { label: t("Target"), value: hide ? HIDDEN : `${f(target)} ${unit}`, tone: "neutral" } : null,
            },
            legend: macros
                ? MACROS.map(m => ({ label: m.label, color: m.color, kind: "bar" as const, note: t("Adding up over the day, as calories.") }))
                : [{ label: def.title, color, kind: "bar", note: t("Adding up, entry by entry.") }, ...(target ? [{ label: t("Target"), color: "var(--chart-target)", kind: "target" as const }] : [])],
            empty: metric === "protein-per-kg" && !weighed.length ? t("Log a weigh-in: protein per kg needs your weight.") : t("Nothing logged on this day."),
            rows: entries.map(e => ({
                key: e.id, label: e.name, sub: hhmm(new Date(e.loggedAt)),
                value: macros ? `${fmt(e.nutrients.proteinG)} · ${fmt(e.nutrients.fatG)} · ${fmt(e.nutrients.carbsG)} g` : `${f(e.nutrients[field] * per)}${hide ? "" : ` ${unit}`}`,
            })),
        });
    }
    return <MetricPage title={def.title} model={model} {...rangeProps(p)} />;
}

// ── Training ─────────────────────────────────────────────────────────────────

type TrainingMetric = "lifts" | "volume" | "effort";

const setKg = (s: LoggedSet) => s.loadKg ?? (s.weight ?? 0) * (s.weightUnit === "lbs" ? LB : 1);

/** What the exercise page shows a day of: one exercise, or a total (`id` null). */
interface Shown { id: string | null; title: string; picker: ReactNode; part: Part }

/** The day's working sets, in the order they were logged. */
function TrainingDay({ def, metric, shown }: { def: MetricDef; metric: TrainingMetric; shown?: Shown }) {
    const p = usePeriod(def);
    const lift = shown?.id ?? null;
    const peeked = () => { const l = peekLogs(), e = peekExercises(); return l && e ? [l, e] as [typeof l, typeof e] : undefined; };
    const { data, loading, error } = useLoad("day-logs", () => Promise.all([getLogs(), searchExercises()]), peeked);
    const [logs, exercises] = data ?? [[], []];
    const names = new Map(exercises.map(e => [e.id, e.name]));

    const all = logs.filter(l => !shown || inPart(l.kind, shown.part)).flatMap(l => l.exercises.flatMap(ex => ex.sets
        .filter(s => s.marker !== "WarmUp" && s.reps != null && (metric !== "effort" || s.rir != null) && (metric !== "lifts" || setKg(s) > 0))
        .map(s => ({ set: s, exerciseId: ex.exerciseId, date: localDate(l.loggedAt), at: l.loggedAt }))));
    const day = pickDay(p, all.filter(x => !lift || x.exerciseId === lift).map(x => x.date));
    const today = all.filter(x => x.date === day).sort((a, b) => a.at.localeCompare(b.at));
    const sets = lift ? today.filter(x => x.exerciseId === lift) : today;

    let model = pending(loading, error);
    if (data) {
        let volume = 0;
        const marks = sets.map((x, i): Mark => {
            const kg = setKg(x.set), reps = x.set.reps!;
            volume += kg * reps;
            const v = metric === "lifts" ? kg : metric === "volume" ? volume : x.set.rir!;
            return {
                tick: String(i + 1), label: t("Set {number} · {exercise}", { number: i + 1, exercise: names.get(x.exerciseId) ?? t("Exercise") }), values: { v },
                value: metric === "lifts" ? `${fmt(kg, kg % 1 ? 1 : 0)} kg × ${reps}` : fmt(v),
                unit: metric === "lifts" ? undefined : metric === "volume" ? t("kg so far") : "RIR",
            };
        });
        const heaviest = Math.max(0, ...sets.map(x => setKg(x.set)));
        const rir = sets.length ? sets.reduce((a, x) => a + (x.set.rir ?? 0), 0) / sets.length : 0;
        const label = metric === "lifts" ? "Weight" : metric === "volume" ? t("Volume so far") : t("Reps in reserve");
        model = dayModel(day, {
            marks,
            series: [{ key: "v", label, kind: "bars", color: "var(--chart-1)" }],
            fromZero: true,
            summary: metric === "lifts" ? { label: t("Heaviest set"), value: sets.length ? fmt(heaviest, heaviest % 1 ? 1 : 0) : "–", unit: "kg" }
                : metric === "volume" ? { label: t("Total"), value: fmt(volume), unit: "kg" }
                    : { label: t("Average RIR"), value: sets.length ? fmt(rir, 1) : "–", unit: t("reps") },
            legend: [{ label, color: "var(--chart-1)", kind: "bar", note: t("One bar per working set, in order.") }],
            empty: metric === "effort" ? t("No sets with reps in reserve on this day.") : t("No working sets on this day."),
        });
    }

    return <MetricPage title={shown?.title ?? def.title} model={model} {...rangeProps(p)} picker={shown?.picker} />;
}

// ── Sleep ────────────────────────────────────────────────────────────────────

const STAGES = [
    { key: "deepMin", label: t("Deep"), color: "var(--chart-sleep-deep)" },
    { key: "remMin", label: "REM", color: "var(--chart-sleep-rem)" },
    { key: "lightMin", label: t("Light"), color: "var(--chart-sleep-light)" },
    { key: "awakeMin", label: t("Awake"), color: "var(--chart-sleep-awake)" },
] as const;

const hm = (min: number) => (min < 60 ? `${Math.round(min)}m` : `${Math.floor(min / 60)}h ${String(Math.round(min % 60)).padStart(2, "0")}m`);

/** Hypnogram rows, top to bottom: awake, then ever deeper sleep. */
const STAGE_ROWS: HypnogramRow[] = [
    { key: "Awake", label: t("Awake"), color: "var(--chart-sleep-awake)" },
    { key: "Rem", label: "REM", color: "var(--chart-sleep-rem)" },
    { key: "Light", label: t("Light"), color: "var(--chart-sleep-light)" },
    { key: "Deep", label: t("Deep"), color: "var(--chart-sleep-deep)" },
];
const ASLEEP_ROW: HypnogramRow = { key: "Asleep", label: t("Asleep"), color: "var(--chart-1)" };

/** The night over time when its stages are known; else how long each stage lasted. */
function SleepDay({ def }: { def: MetricDef }) {
    const p = usePeriod(def);
    const from = shiftDate(p.realToday, -LOOK_BACK);
    const { data, loading, error } = useLoad(`sleep-days:${from}`, () => getHealth(from, p.realToday));
    const nights = data ? toNights(data.sleep) : [];
    const day = pickDay(p, nights.map(n => n.date));
    const detail = useLoad(data ? `sleep-night:${day}` : null, () => getSleepNight(day));
    const timeline = detail.data?.night?.stages.length ? detail.data.night : null;
    const heart = useNightHeart(timeline, data?.heartRate);

    if (data && timeline) {
        const night = nights.find(n => n.date === day);
        const start = Date.parse(timeline.start);
        const totalMin = (Date.parse(timeline.end) - start) / 60_000;
        const present = new Set(timeline.stages.map(s => s.stage));
        const rows = present.has("Asleep")
            ? [STAGE_ROWS[0], ASLEEP_ROW, ...STAGE_ROWS.slice(1).filter(r => present.has(r.key as SleepStageKind))]
            : STAGE_ROWS;
        const name = new Map(rows.map(r => [r.key, r.label]));
        const at = (min: number) => hhmm(new Date(start + min * 60_000));
        const totals = STAGES.map(s => ({ ...s, min: timeline[s.key] })).filter(s => s.min != null);
        const model = dayModel(day, {
            marks: timeline.stages.map(s => ({
                tick: "", label: t("{value} · {value2} to {value3}", { value: name.get(s.stage) ?? "", value2: at(s.startMin), value3: at(s.endMin) }),
                values: { [s.stage]: 1 }, value: hm(s.endMin - s.startMin),
            })),
            series: [],
            summary: {
                label: t("Asleep"), value: hm(night?.asleepMin ?? timeline.asleepMin),
                diff: { label: t("In bed"), value: t("{value} to {value2}", { value: at(0), value2: at(totalMin) }), tone: "neutral" },
            },
            legend: rows.map(r => ({ label: r.label, color: r.color, kind: "bar" as const })),
            empty: t("No sleep recorded for this night."),
            rows: totals.map(s => ({ key: s.key, label: s.label, value: hm(s.min!) })),
        });
        return (
            <MetricPage title={def.title} model={model} {...rangeProps(p)} overlay={heart?.state}
                chart={pick => (
                    <Hypnogram over={heart?.points} rows={rows} spans={timeline.stages.map(s => ({ row: s.stage, startMin: s.startMin, endMin: s.endMin }))}
                        start={start} totalMin={totalMin} {...pick} />
                )} />
        );
    }

    // Stage totals but no timeline (imported before Bloom kept it, or a source that only sends totals): one bar across
    // the night, split by share, rather than four bars that read like a chart over time.
    const shareNight = data && detail.data ? nights.find(n => n.date === day) : undefined;
    if (shareNight && hasStages(shareNight)) {
        const segments = STAGES.filter(s => (shareNight[s.key] ?? 0) > 0)
            .map(s => ({ key: s.key, label: s.label, color: s.color, min: shareNight[s.key]! }));
        const total = segments.reduce((thing, s) => thing + s.min, 0) || 1;
        const clockOf = (min: number) => `${String(Math.floor(min / 60) % 24).padStart(2, "0")}:${String(Math.round(min % 60)).padStart(2, "0")}`;
        const bed = clockOf(shareNight.bedMin), wake = clockOf(shareNight.wakeMin);
        const model = dayModel(day, {
            marks: segments.map(s => ({ tick: "", label: t("{label} · {value}% of the night", { label: s.label, value: Math.round((s.min / total) * 100) }), values: { [s.key]: 1 }, value: hm(s.min) })),
            series: [],
            summary: { label: t("Asleep"), value: hm(shareNight.asleepMin), diff: { label: t("In bed"), value: t("{bed} to {wake}", { bed, wake }), tone: "neutral" } },
            legend: segments.map(s => ({ label: s.label, color: s.color, kind: "bar" as const })),
            empty: t("No sleep recorded for this night."),
            rows: segments.map(s => ({ key: s.key, label: s.label, value: hm(s.min) })),
        });
        return (
            <MetricPage title={def.title} model={model} {...rangeProps(p)}
                chart={pick => <StageShare segments={segments} from={bed} to={wake} {...pick} />} />
        );
    }

    let model = pending(loading || detail.loading, error ?? detail.error);
    if (data && detail.data) {
        const night = nights.find(n => n.date === day);
        const staged = night && hasStages(night);
        const marks: Mark[] = !night ? [] : (staged
            ? STAGES.map(s => ({ label: s.label, min: night[s.key] ?? 0, key: s.key as string }))
            : [{ label: t("Asleep"), min: night.asleepMin, key: "total" }]
        ).map(s => ({ tick: s.label, label: s.label, values: { [s.key]: s.min / 60 }, value: hm(s.min) }));
        model = dayModel(day, {
            marks,
            series: staged
                // One shared stack: each stage's slot then holds one full-width bar.
                ? STAGES.map(s => ({ key: s.key, label: s.label, kind: "bars" as const, color: s.color, stack: "sleep" }))
                : [{ key: "total", label: t("Time asleep"), kind: "bars", color: "var(--chart-1)" }],
            fromZero: true,
            summary: { label: t("Asleep"), value: night ? hm(night.asleepMin) : "–" },
            legend: staged ? STAGES.map(s => ({ label: s.label, color: s.color, kind: "bar" as const })) : [],
            empty: t("No sleep recorded for this night."),
        });
    }
    return <MetricPage title={def.title} model={model} {...rangeProps(p)} />;
}

// ── Heart rate ───────────────────────────────────────────────────────────────

const SLOT = 5;

type SpanOf = (key: string, kind: ActivitySpan["kind"], from: number, to: number, name: string, href: string) => ActivitySpan | null;

/** A session's stretch for the activity row: a linked recording's start and length, else a cardio session's logged
 *  start and its sets' time. Lifting opens in the logbook, a session with a route in its analysis. */
function sessionSpan(l: LoggedWorkout, span: SpanOf) {
    const sets = l.exercises.flatMap(e => e.sets);
    const kind = dominantType(sets.map(x => ({ type: x.type }))) === "cardio" ? "cardio" : "strength";
    const routed = l.exercises.find(e => e.gpxData || e.hasRoute);
    const href = routed ? `/activities/${l.id}?exercise=${routed.order}` : `/logbook/${l.id}`;
    if (l.recording) {
        const from = Date.parse(l.recording.startedAt);
        return span(`log-${l.id}`, kind, from, from + l.recording.elapsedSeconds * 1000, l.name, href);
    }
    if (kind !== "cardio") return null;
    const seconds = sets.reduce((sum, x) => { const [h, m, sec] = parseDuration(x.duration ?? null); return sum + h * 3600 + m * 60 + sec; }, 0);
    const from = Date.parse(l.loggedAt);
    return seconds > 0 ? span(`log-${l.id}`, kind, from, from + seconds * 1000, l.name, href) : null;
}

function HeartRateDay({ def }: { def: MetricDef }) {
    const p = usePeriod(def);
    const from = shiftDate(p.realToday, -LOOK_BACK);
    const days = useLoad(`hr-days:${from}`, () => getHealth(from, p.realToday));
    const day = pickDay(p, (days.data?.heartRate ?? []).map(d => d.date));
    const readings = useLoad(days.data ? `hr-day:${day}` : null, () => getHeartRateDay(day));
    const summary = readings.data?.avgBpm != null ? readings.data : null;
    // Without zones (the request failed) the line just stays one colour.
    const zones = useLoad("hr-zones", getZones);
    // Sessions for the activity row, a ride to school too: it raises your heart rate as much. The chart doesn't wait for them.
    const everydayOn = useFeature("everydayActivity");
    const every = useLoad(everydayOn ? "logs-every-kind" : null, getLogsOfEveryKind, peekLogsOfEveryKind);
    const workouts = useLoad(everydayOn ? null : "logs", getLogs, peekLogs);
    const logs = everydayOn ? every : workouts;
    const bounds = zones.data ? zones.data.zones?.upperBounds ?? zones.data.automatic.upperBounds : null;

    let model = pending(days.loading || readings.loading, days.error ?? readings.error);
    if (days.data && readings.data && !zones.loading) {
        const bySlot = new Map(readings.data.slots.map(s => [s.minute / SLOT, s.bpm]));
        // Midnight to midnight on your clock; a day the clocks change is an hour shorter or longer.
        const slots = Math.round(readings.data.minutes / SLOT);
        const midnight = new Date(`${day}T00:00:00`).getTime();
        /** "06:35", with seconds only off the minute; the end of the day is 24:00, not the next day's 00:00. */
        const at = (slot: number) => {
            if (slot >= slots) return "24:00";
            const d = new Date(midnight + Math.round(slot * SLOT * 60) * 1000);
            return d.getSeconds() ? d.toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit", second: "2-digit" }) : hhmm(d);
        };
        // The day's activity row: every sleep that touches it (last night's end, tonight's start, a nap) and every
        // session with a known start and length, in slots. Each opens its own page.
        const slotOf = (ms: number) => (ms - midnight) / (SLOT * 60_000);
        const span: SpanOf = (key, kind, from, to, name, href) => {
            const start = Math.max(0, slotOf(from)), end = Math.min(slots, slotOf(to));
            return end > start ? { key, kind, start, end, href, label: t("{name}, {from} to {to}", { name, from: hhmm(new Date(from)), to: hhmm(new Date(to)) }) } : null;
        };
        const sleeps = days.data.sleep.map(z => span(`sleep-${z.startUtc}`, "sleep", Date.parse(z.startUtc), Date.parse(z.endUtc), t("Sleep"),
            `${metricPath("sleep")}?range=1D&day=${localDate(z.endUtc)}`));
        const sessions = (logs.data ?? []).map(l => sessionSpan(l, span));
        const activities = [...sleeps, ...sessions].filter((a): a is ActivitySpan => a != null);
        const asleep = (slot: number) => activities.some(a => a.kind === "sleep" && slot >= a.start && slot < a.end);
        // The strip opens on the first session, else around the day's highest reading.
        const session = activities.find(a => a.kind !== "sleep");
        const peak = readings.data.slots.reduce<{ minute: number; bpm: number } | null>((m, r) => (!m || r.bpm > m.bpm ? r : m), null);
        const around = (from: number, to: number): [number, number] => [Math.max(0, Math.floor(from) - 6), Math.min(slots - 1, Math.ceil(to) + 6)];
        const zoomStart = session ? around(session.start, session.end) : peak ? around(peak.minute / SLOT - 18, peak.minute / SLOT + 18) : undefined;
        // The lowest and highest reading in every slot: what its average hides.
        const between = readings.data.detail ? extremesEvery(readings.data.detail, (SLOT * 60) / DETAIL_S) : [];
        // The slots are rounded: the line is drawn from the readings themselves, or it moves in steps. A short dip is on it.
        const line = readings.data.detail ? throughStandouts(averageEvery(readings.data.detail, (SLOT * 60) / DETAIL_S), between) : [];
        const valueAt = (slot: number) => (bySlot.has(slot) ? line[slot] ?? bySlot.get(slot)! : null);
        const reading = (slot: number, exact: number | null, range?: { low: number; high: number } | null) => {
            const bpm = exact == null ? null : Math.round(exact);
            return {
                label: at(slot), value: bpm == null ? "–" : fmt(bpm),
                unit: [range && range.low < range.high ? `bpm (${range.low}–${range.high})` : "bpm", bounds && bpm != null ? ZONE_NAMES[zoneOf(bounds, bpm)] : null, asleep(slot) ? t("asleep") : null].filter(Boolean).join(" · "),
            };
        };
        const marks: Mark[] = !bySlot.size ? [] : Array.from({ length: slots }, (_, i) => ({
            tick: i % 72 === 0 ? at(i) : "", values: { v: valueAt(i) }, ...reading(i, valueAt(i), between[i]),
        }));
        model = dayModel(day, {
            marks,
            series: [{ key: "v", label: t("Heart rate"), kind: "line", color: "var(--chart-1)", gaps: true, smooth: true,
                zones: bounds ? { bounds, colors: ZONE_NAMES.map((_, i) => zoneColourVar(i)) } : undefined }],
            summary: {
                label: t("Average"), value: summary ? fmt(summary.avgBpm!) : "–", unit: "bpm",
                diff: summary ? { label: t("Range"), value: t("{minBpm} to {maxBpm} bpm", { minBpm: summary.minBpm ?? "–", maxBpm: summary.maxBpm ?? "–" }), tone: "neutral" } : null,
            },
            legend: [
                ...(bounds
                    ? zoneRanges(bounds).map(r => ({ label: ZONE_NAMES[r.zone], color: zoneColourVar(r.zone), kind: "line" as const, note: `${formatRange(r)} bpm` }))
                    : [{ label: t("Heart rate"), color: "var(--chart-1)", kind: "line" as const, note: t("Averaged per five minutes; zoom in for every reading. A break is time without readings.") }]),
            ],
            empty: t("No heart-rate readings on this day."),
            rows: [],
            activities, zoomStart, zoomStep: 3, moment: at,
            closeUps: readings.data.detail ? heartRateCloseUps(readings.data.detail, SLOT, reading) : undefined,
        });
    }
    return <MetricPage title={def.title} model={model} {...rangeProps(p)} />;
}

// ── Cardio ───────────────────────────────────────────────────────────────────

/** A track is drawn with about this many points. */
const TRACK_POINTS = 240;

/** The day's first activity with a GPS track over its duration; without one, a bar per activity. */
function CardioDay({ def, shown }: { def: MetricDef; shown?: Shown }) {
    const p = usePeriod(def);
    const activity = shown?.id ?? null;
    const series = useExerciseDays(activity, activity ? null : "Cardio", p.realToday);
    // Best efforts (no `shown`) only come from training.
    const sessions = (series.data?.sessions ?? []).filter(s => inPart(s.kind, shown?.part ?? "training"));
    const day = pickDay(p, sessions.map(s => s.date));
    const mine = sessions.filter(s => s.date === day);
    const track = useLoad(series.data ? `cardio-track:${day}:${activity}` : null, async () => {
        for (const s of mine) {
            const streams = await getRouteStreams(s.workoutId).catch(() => null);
            if (streams?.timeS) return streams;
        }
        return null;
    });

    let model = pending(series.loading || track.loading, series.error ?? track.error);
    if (series.data && track.data !== undefined) {
        const thing = track.data;
        const names = new Map(series.data.exercises.map(a => [a.exerciseId, a.name]));
        const km = mine.reduce((a, s) => a + s.distanceKm, 0), min = mine.reduce((a, s) => a + s.minutes, 0);
        const summary = { label: t("Distance"), value: fmt(km, 1), unit: "km", diff: { label: t("Time"), value: hm(min), tone: "neutral" as const } };
        const rows = mine.map(s => ({
            key: `${s.workoutId}-${s.exerciseId}`, label: names.get(s.exerciseId) ?? t("Activity"), sub: dayLabel(s.date),
            value: s.distanceKm ? `${fmt(s.distanceKm, 1)} km` : hm(s.minutes),
        }));
        if (thing?.timeS) {
            const time = thing.timeS;
            const step = Math.max(1, Math.ceil(time.length / TRACK_POINTS));
            const idx = time.map((_, i) => i).filter(i => i % step === 0 || i === time.length - 1);
            const hasHr = !!thing.hr;
            const marks = idx.map((i, n): Mark => {
                const elapsed = Math.round((time[i] - time[0]) / 60);
                const speed = thing.speedMps?.[i] ?? null;
                const hr = thing.hr?.[i] ?? null;
                const distance = thing.distanceM[i] / 1000;
                return {
                    tick: n % Math.ceil(idx.length / 5) === 0 ? `${elapsed} min` : "", label: t("{elapsed} min in", { elapsed }),
                    values: { v: hasHr ? hr : distance },
                    value: fmt(distance, 2), unit: `km${speed ? ` · ${formatPaceMinKm(1000 / speed / 60)} /km` : ""}${hr ? ` · ${fmt(hr)} bpm` : ""}`,
                };
            });
            const label = hasHr ? t("Heart rate") : "Distance";
            model = dayModel(day, {
                marks, summary, rows,
                series: [{ key: "v", label, kind: "line", color: "var(--chart-2)" }],
                legend: [{ label, color: "var(--chart-2)", kind: "line" }],
                empty: t("No activity on this day."),
            });
        } else {
            model = dayModel(day, {
                marks: mine.map((s, i): Mark => ({
                    tick: String(i + 1), label: names.get(s.exerciseId) ?? t("Activity"), values: { v: s.distanceKm || s.minutes },
                    value: s.distanceKm ? fmt(s.distanceKm, 1) : hm(s.minutes), unit: s.distanceKm ? "km" : undefined,
                })),
                summary, rows, fromZero: true,
                series: [{ key: "v", label: t("Distance"), kind: "bars", color: "var(--chart-2)" }],
                legend: [{ label: t("Each activity"), color: "var(--chart-2)", kind: "bar" }],
                empty: t("No activity on this day."),
            });
        }
    }
    return <MetricPage title={shown?.title ?? def.title} model={model} {...rangeProps(p)} picker={shown?.picker} />;
}

/** Every session of an exercise or a total, to find its days in. */
function useExerciseDays(exerciseId: string | null, total: "Strength" | "Cardio" | null, today: string) {
    const path = exercisesPath(exerciseId, total, null, today, "Month");
    return useLoad(path, () => getExerciseSeries(exerciseId, total, null, today, "Month"), () => peekSeries<GetExerciseSeriesOutput>(path));
}

/** A day of the exercise page: a lift's sets (or the volume they add up to), or the ride itself. */
function ExerciseDay({ def }: { def: MetricDef }) {
    const p = usePeriod(def);
    const { id } = useParams();
    const [params] = useSearchParams();
    const total = TOTALS.find(x => x.id === id);
    const { data, loading, error } = useExerciseDays(total ? null : id ?? null, total?.measure ?? null, p.realToday);
    if (!data) return <MetricPage title={total?.label ?? def.title} model={pending(loading, error)} {...rangeProps(p)} />;
    const lead = liftInstead(id, params, data);
    if (lead) return <Navigate to={{ pathname: metricPath("exercises", lead), search: params.toString() }} replace />;
    const shown: Shown = {
        part: partOf(params, data.hasEveryday),
        id: data.selected, title: total?.label ?? data.exercises.find(e => e.exerciseId === data.selected)?.name ?? def.title,
        picker: <ExercisePicker data={data} total={total?.id} kinds={data.hasEveryday} />,
    };
    if (data.measure === "Cardio") return <CardioDay def={def} shown={shown} />;
    const strong = data.selected && (params.get("show") === "heaviest" || params.get("show") === "e1rm");
    return <TrainingDay def={def} metric={strong ? "lifts" : "volume"} shown={shown} />;
}

/** The 1D page of a metric in `DAY_METRICS` (MetricRoute). */
export function DayPage({ def }: { def: MetricDef }) {
    switch (def.key) {
        case "calories": case "macros": case "protein": case "protein-per-kg": return <FoodDay def={def} metric={def.key} />;
        case "exercises": return <ExerciseDay def={def} />;
        case "effort": return <TrainingDay def={def} metric={def.key} />;
        case "sleep": return <SleepDay def={def} />;
        case "heart-rate": return <HeartRateDay def={def} />;
        default: return <CardioDay def={def} />;
    }
}
