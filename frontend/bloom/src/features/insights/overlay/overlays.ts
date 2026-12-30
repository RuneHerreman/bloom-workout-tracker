import { getBody, localToday, peekBody, type BodyEntry } from "../../body/api.ts";
import { getEnergyBalance, getExpenditure } from "../../food/api.ts";
import { shiftDate } from "../../food/timeline.ts";
import type { EnergyDayData, ExpenditureData, FoodDaySummaryData } from "../../food/types.ts";
import { getActiveMinutes, getHealth, peekHealth, type GetActiveMinutesOutput, type HealthData, type HeartMetricsData } from "../../health/api.ts";
import type { PreferencesResponse } from "../../settings/types.ts";
import { weightTrend } from "../../../utils/bodyMath.ts";
import {
    exercisesPath, getExerciseSeries, getTrainingLoad, getTrainingSeries, peekSeries, trainingPath,
    type GetExerciseSeriesOutput, type TrainingLoadData, type TrainingPoint, type TrainingSeries,
} from "../api.ts";
import { foodDays } from "../foodDays.ts";
import { METRIC_BY_KEY, type MetricKey, type SectionKey } from "../metrics.ts";
import { signed } from "../metric/model.ts";
import { bucketize, bucketStart, mean, nextBucket, toMs, type Bucket } from "../range.ts";
import { fmt } from "../pages/shared.ts";
import { toNights } from "../sleepStats.ts";
import { t } from "../../../i18n/index.ts";

/** A value on a day, or on the first day of the bucket it was summed over. */
export interface Dated { date: string; value: number }
export interface Reading { value: string; unit?: string }
export interface OverlayPeriod { from: string; to: string; bucket: Bucket }

interface Request { key: string; load: () => Promise<unknown>; peek?: () => unknown }

/** A metric that can lie behind another one's graph: where its numbers come from and how they read. */
export interface OverlayDef {
    key: MetricKey;
    title: string;
    section: SectionKey;
    /** What to ask the server, under the key the metric's own page uses, so the two share one answer. */
    ask: (p: OverlayPeriod) => Request;
    /** The answer as one value per day (or per bucket, with `perBucket`). */
    read: (data: unknown, p: OverlayPeriod) => Dated[];
    /** The server adds these up per bucket itself. */
    perBucket?: boolean;
    /** How days become a week or a month; the average when left out. */
    reduce?: (bucket: Bucket) => (values: number[]) => number;
    format: (v: number, bucket: Bucket) => Reading;
    /** Hidden with "Hide sensitive numbers", like on its own page. */
    sensitive?: boolean;
    /** A setting besides its module that turns it off. */
    on?: (p: PreferencesResponse) => boolean;
}

interface Source<T> { ask: (p: OverlayPeriod) => Request; type?: T }

/** The health API reads at most 2000 days at once, training load 4000; energy balance goes 12 weeks at a time. */
const MOST = { health: 1999, load: 3999, food: 730, energy: 52 * 7 };
const back = (p: OverlayPeriod, days: number) => { const first = shiftDate(p.to, -days); return p.from > first ? p.from : first; };
const weeksIn = (from: string, to: string) => Math.ceil((toMs(to) - toMs(from)) / (7 * 86_400_000)) + 1;

const health: Source<HealthData> = { ask: p => {
    const from = back(p, MOST.health);
    return { key: `${from}|${p.to}`, load: () => getHealth(from, p.to), peek: () => peekHealth(from, p.to) };
} };
const body: Source<BodyEntry[]> = { ask: () => ({ key: "body", load: getBody, peek: peekBody }) };
const food: Source<FoodDaySummaryData[]> = { ask: p => {
    const from = back(p, MOST.food);
    return { key: `food:${from}:${p.to}`, load: () => foodDays(from, p.to) };
} };
const load: Source<TrainingLoadData | null> = { ask: p => {
    const from = back(p, MOST.load);
    return { key: `training-load:${from}:${p.to}`, load: () => getTrainingLoad(from, p.to) };
} };
const activeMinutes: Source<GetActiveMinutesOutput> = { ask: p => {
    const from = bucketStart(back(p, MOST.health - 9), "Week");
    return { key: `active-minutes|${from}|${p.to}`, load: () => getActiveMinutes(from, p.to) };
} };
const training: Source<TrainingSeries> = { ask: p => {
    const path = trainingPath(p.from, p.to, p.bucket);
    return { key: path, load: () => getTrainingSeries(p.from, p.to, p.bucket), peek: () => peekSeries<TrainingSeries>(path) };
} };
const cardio: Source<GetExerciseSeriesOutput> = { ask: p => {
    const path = exercisesPath(null, "Cardio", p.from, p.to, p.bucket);
    return { key: path, load: () => getExerciseSeries(null, "Cardio", p.from, p.to, p.bucket), peek: () => peekSeries<GetExerciseSeriesOutput>(path) };
} };
const expenditure: Source<ExpenditureData | null> = { ask: p => {
    const weeks = Math.min(104, weeksIn(p.from, p.to));
    return { key: `expenditure:${p.to}:${weeks}`, load: () => getExpenditure(p.to, weeks) };
} };
const energy: Source<EnergyDayData[]> = { ask: p => {
    const from = back(p, MOST.energy);
    return { key: `energy-days:${from}:${p.to}`, load: async () => {
        const ends: string[] = [];
        for (let end = p.to; bucketStart(end, "Week") >= bucketStart(from, "Week"); end = shiftDate(end, -7 * 12)) ends.push(end);
        const parts = await Promise.all(ends.map(end => getEnergyBalance(localToday(), end, Math.min(12, weeksIn(from, end)))));
        return parts.flatMap(part => part?.weeks.flatMap(w => w.days) ?? []);
    } };
} };

/** The dated values of a list, without the days that have none. */
function values<T>(items: T[], date: (item: T) => string, value: (item: T) => number | null | undefined): Dated[] {
    return items.flatMap(item => { const v = value(item); return v == null ? [] : [{ date: date(item), value: v }]; });
}

/** A trend still stands this many days after the weigh-in it was worked out on. */
const TREND_DAYS = 6;
function weightDays(entries: BodyEntry[]): Dated[] {
    const sorted = [...entries].sort((a, b) => a.date.localeCompare(b.date));
    const trend = weightTrend(sorted.map(e => ({ day: Math.round(toMs(e.date) / 86_400_000), kg: e.weightKg })));
    return sorted.flatMap((e, i) => {
        const until = shiftDate(e.date, TREND_DAYS), next = sorted[i + 1]?.date;
        const days: Dated[] = [];
        for (let d = e.date; d <= until && (!next || d < next); d = shiftDate(d, 1)) days.push({ date: d, value: trend[i] });
        return days;
    });
}

const sum = (vs: number[]) => vs.reduce((a, b) => a + b, 0);
const last = () => (vs: number[]) => vs[vs.length - 1];
/** Active minutes as on their page: a week added up, a month as its average week. */
const perWeek = (b: Bucket) => (b === "Month" ? (vs: number[]) => mean(vs) * 7 : sum);

const plain = (unit?: string, digits = 0) => (v: number): Reading => ({ value: fmt(v, digits), unit });
const hours = (v: number): Reading => { const min = Math.round(v * 60); return { value: `${Math.floor(min / 60)}h ${String(min % 60).padStart(2, "0")}m` }; };
const kilos = (v: number): Reading => (v >= 10_000 ? { value: fmt(v / 1000, 1), unit: "t" } : { value: fmt(v), unit: "kg" });

type Def<T> = Omit<OverlayDef, "key" | "title" | "section" | "ask" | "read"> & { title?: string; read: (data: T, p: OverlayPeriod) => Dated[] };
/** `source` and `read` are checked against each other here; from there on the answer is just what the source gave. */
const define = <T,>(key: MetricKey, source: Source<T>, def: Def<T>): OverlayDef => ({
    ...def, key, title: def.title ?? METRIC_BY_KEY[key].title, section: METRIC_BY_KEY[key].section,
    ask: source.ask, read: (data, p) => def.read(data as T, p),
});
const heart = (key: MetricKey, pick: (h: HeartMetricsData) => number | null | undefined, format: OverlayDef["format"]) =>
    define(key, health, { read: h => values(h.heart, x => x.date, pick), format });
const trained = (key: MetricKey, pick: (p: TrainingPoint) => number | null, format: OverlayDef["format"]) =>
    define(key, training, { read: s => values(s.points, x => x.start, pick), format, perBucket: true });

/** Every metric with one value per day or bucket, in the order the Insights index shows them. */
export const OVERLAYS: OverlayDef[] = [
    trained("workouts", x => x.workouts, v => ({ value: fmt(v, v % 1 ? 1 : 0) })),
    trained("volume", x => x.volumeKg, kilos),
    trained("effort", x => x.avgRir, plain("RIR", 1)),
    define("load", load, { read: l => values(l?.days ?? [], d => d.date, d => d.load), format: plain() }),
    define("weight", body, { read: weightDays, reduce: last, format: plain("kg", 1), sensitive: true }),
    define("body-fat", body, { read: b => values(b, e => e.date, e => e.bodyFatPct), format: plain("%", 1) }),
    define("calories", food, { read: f => values(f.filter(d => d.entries > 0), d => d.date, d => d.totals.kcal), format: plain("kcal"), sensitive: true }),
    define("protein", food, { read: f => values(f.filter(d => d.entries > 0), d => d.date, d => d.totals.proteinG), format: plain("g") }),
    define("expenditure", expenditure, {
        // One estimate a week: it holds for each of its days.
        read: e => values(e?.weeks ?? [], w => w.weekStart, w => w.expenditureKcal)
            .flatMap(w => Array.from({ length: 7 }, (_, i) => ({ date: shiftDate(w.date, i), value: w.value }))),
        format: plain("kcal"), sensitive: true, on: p => p.feedback.expenditureEstimate,
    }),
    define("energy-balance", energy, {
        read: days => values(days, d => d.date, d => d.balanceKcal),
        format: v => ({ value: signed(v, 0), unit: "kcal" }), sensitive: true, on: p => p.feedback.energyBalance,
    }),
    define("sleep", health, { read: h => nightHours(h), format: hours }),
    heart("hrv", h => h.hrvRmssdMs, plain("ms")),
    heart("resting-hr", h => h.restingHr, plain("bpm")),
    define("heart-rate", health, { read: h => values(h.heartRate, d => d.date, d => d.avgBpm), format: plain("bpm") }),
    heart("vo2-max", h => h.vo2Max, plain("ml/kg/min", 1)),
    heart("spo2", h => h.spO2Pct, plain("%", 1)),
    heart("respiratory-rate", h => h.respiratoryRate, plain(t("per min"), 1)),
    define("steps", health, { read: h => values(h.activity, d => d.date, d => d.steps), format: plain() }),
    define("active-minutes", activeMinutes, { read: a => values(a.days, d => d.date, d => d.guideline), reduce: perWeek, format: plain("min") }),
    define("cardio", cardio, { title: t("Cardio distance"), read: s => values(s.points, x => x.start, x => x.all.distanceKm), format: plain("km", 1), perBucket: true }),
];

/** Time asleep per night, as the Sleep page counts a night. */
function nightHours(h: HealthData): Dated[] {
    return toNights(h.sleep).map(n => ({ date: n.date, value: n.asleepMin / 60 }));
}

const RECOVERY: MetricKey[] = ["sleep", "load", "resting-hr"];
/** What makes sense behind a page's graph, most telling first; the rest is under "More". */
const SUGGESTED: Partial<Record<MetricKey, MetricKey[]>> = {
    sleep: ["hrv", "resting-hr", "load"],
    hrv: ["sleep", "load"],
    "resting-hr": ["sleep", "load"],
    load: ["resting-hr", "hrv", "sleep"],
    weight: ["calories", "energy-balance", "steps"],
    "body-fat": ["weight", "calories", "protein"],
    calories: ["weight", "steps", "load"],
    macros: ["weight", "calories", "load"],
    protein: ["weight", "volume"],
    "protein-per-kg": ["weight", "volume"],
    expenditure: ["calories", "weight", "steps"],
    "energy-balance": ["weight", "steps", "load"],
    volume: ["weight", "sleep", "protein"],
    muscles: ["weight", "sleep", "protein"],
    cardio: ["resting-hr", "vo2-max"],
    "best-efforts": ["vo2-max", "resting-hr", "cardio"],
    "vo2-max": ["resting-hr", "cardio"],
    steps: ["weight", "calories", "sleep"],
    "active-minutes": ["resting-hr", "sleep", "weight"],
    spo2: ["respiratory-rate", "resting-hr", "sleep"],
    "respiratory-rate": ["resting-hr", "hrv", "sleep"],
    "heart-rate": ["sleep", "load", "steps"],
};

/** The overlays a page offers: never its own metric, nor one that is switched off. */
export function overlaysFor(page: MetricKey, preferences: PreferencesResponse): { suggested: OverlayDef[]; others: OverlayDef[] } {
    const offered = OVERLAYS.filter(o => {
        const { module } = METRIC_BY_KEY[o.key];
        return o.key !== page && (!module || preferences.modules[module]) && (o.on?.(preferences) ?? true);
    });
    const suggested = (SUGGESTED[page] ?? RECOVERY).flatMap(key => offered.find(o => o.key === key) ?? []);
    return { suggested, others: offered.filter(o => !suggested.includes(o)) };
}

/** The overlay's values on the same buckets as the graph; a bucket without data is null, so the line breaks there. */
export function overlayBuckets(def: OverlayDef, data: unknown, p: OverlayPeriod): { start: string; value: number | null }[] {
    // What the server summed is dated on the bucket's first day, which can lie before the period's.
    const from = def.perBucket ? bucketStart(p.from, p.bucket) : p.from;
    return bucketize(def.read(data, p), d => d.date, d => d.value, from, p.to, p.bucket, def.reduce?.(p.bucket) ?? mean);
}

/** The last day a graph's buckets cover, not past today. */
export function lastDay(starts: string[], bucket: Bucket, today: string): string {
    const end = shiftDate(nextBucket(starts[starts.length - 1], bucket), -1);
    return end < today ? end : today;
}
