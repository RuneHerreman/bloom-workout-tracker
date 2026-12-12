import type { Module } from "../../context/PreferencesContext.tsx";
import type { Bucket, RangeKey } from "./range.ts";

export type MetricKey =
    | "workouts" | "volume" | "effort" | "records" | "lifts" | "muscles" | "load"
    | "weight" | "body-fat"
    | "calories" | "macros" | "protein" | "protein-per-kg" | "expenditure" | "energy-balance"
    | "sleep" | "hrv" | "resting-hr" | "heart-rate" | "vo2-max" | "spo2" | "respiratory-rate" | "steps"
    | "cardio" | "best-efforts" | "routes" | "gear";

export type SectionKey = "training" | "body" | "nutrition" | "recovery" | "cardio";

export interface MetricDef {
    key: MetricKey;
    title: string;
    /** One line on the index tile and under the page title. */
    hint: string;
    section: SectionKey;
    module?: Module;
    defaultRange: RangeKey;
    /** Measured every day (weight, sleep): days stay the default averaging for longer. */
    daily: boolean;
    /** Only these averagings make sense (expenditure is weekly by nature). */
    buckets?: Bucket[];
    /** A page of its own elsewhere (the route explorer). */
    path?: string;
}

export const SECTIONS: { key: SectionKey; title: string; module?: Module }[] = [
    { key: "training", title: "Training" },
    { key: "body", title: "Body" },
    { key: "nutrition", title: "Nutrition", module: "nutrition" },
    { key: "recovery", title: "Recovery", module: "healthData" },
    { key: "cardio", title: "Cardio", module: "cardio" },
];

/** Every metric, in the order the index shows them. One page each; lifts, muscles and cardio pick an item on theirs. */
export const METRICS: MetricDef[] = [
    { key: "lifts", title: "Lifts", hint: "Estimated 1RM per session", section: "training", defaultRange: "6M", daily: false },
    { key: "workouts", title: "Workouts", hint: "Sessions against your weekly goal", section: "training", defaultRange: "3M", daily: false },
    { key: "volume", title: "Volume", hint: "Weight lifted: reps × kg", section: "training", defaultRange: "3M", daily: false },
    { key: "muscles", title: "Muscle volume", hint: "Working sets per body area", section: "training", defaultRange: "3M", daily: false },
    { key: "effort", title: "Effort", hint: "Average reps in reserve: lower is harder", section: "training", defaultRange: "3M", daily: false },
    { key: "load", title: "Training load", hint: "Fitness, fatigue and form", section: "training", module: "trainingScience", defaultRange: "3M", daily: true },
    { key: "gear", title: "Gear", hint: "What your shoes, bike and belt have done", section: "training", defaultRange: "1Y", daily: false },
    { key: "records", title: "Records", hint: "New heaviest sets", section: "training", defaultRange: "1Y", daily: false },
    { key: "weight", title: "Weight trend", hint: "Smoothed trend and scale weight", section: "body", defaultRange: "3M", daily: true },
    { key: "body-fat", title: "Body fat", hint: "Your body fat readings", section: "body", defaultRange: "6M", daily: true },
    { key: "calories", title: "Calories", hint: "Daily intake against your target", section: "nutrition", module: "nutrition", defaultRange: "1M", daily: true },
    { key: "macros", title: "Macros", hint: "Protein, fat and carbs per day", section: "nutrition", module: "nutrition", defaultRange: "1M", daily: true },
    { key: "protein", title: "Protein", hint: "Grams per day against your target", section: "nutrition", module: "nutrition", defaultRange: "1M", daily: true },
    { key: "protein-per-kg", title: "Protein per kg", hint: "Grams per kg of body weight", section: "nutrition", module: "nutrition", defaultRange: "1M", daily: true },
    { key: "expenditure", title: "Expenditure", hint: "What Bloom thinks you burn a day", section: "nutrition", module: "nutrition", defaultRange: "3M", daily: false, buckets: ["Week", "Month"] },
    { key: "energy-balance", title: "Energy balance", hint: "Intake minus expenditure, per day", section: "nutrition", module: "nutrition", defaultRange: "3M", daily: false, buckets: ["Week", "Month"] },
    { key: "sleep", title: "Sleep", hint: "Time asleep per night", section: "recovery", module: "healthData", defaultRange: "1M", daily: true },
    { key: "hrv", title: "HRV", hint: "Heart rate variability overnight", section: "recovery", module: "healthData", defaultRange: "1M", daily: true },
    { key: "resting-hr", title: "Resting heart rate", hint: "Beats per minute at rest", section: "recovery", module: "healthData", defaultRange: "1M", daily: true },
    { key: "heart-rate", title: "Heart rate", hint: "Every reading, averaged per day", section: "recovery", module: "healthData", defaultRange: "1M", daily: true },
    { key: "vo2-max", title: "VO2 max", hint: "Cardio fitness estimate", section: "recovery", module: "healthData", defaultRange: "3M", daily: true },
    { key: "spo2", title: "Blood oxygen", hint: "Average SpO2 per day", section: "recovery", module: "healthData", defaultRange: "1M", daily: true },
    { key: "respiratory-rate", title: "Respiratory rate", hint: "Breaths per minute", section: "recovery", module: "healthData", defaultRange: "1M", daily: true },
    { key: "steps", title: "Steps", hint: "Steps per day", section: "recovery", module: "healthData", defaultRange: "1M", daily: true },
    { key: "cardio", title: "Cardio", hint: "Distance, time and pace per activity", section: "cardio", module: "cardio", defaultRange: "3M", daily: false },
    { key: "routes", title: "Routes", hint: "Every GPS track on one map", section: "cardio", module: "cardio", defaultRange: "All", daily: false, path: "/insights/routes" },
    { key: "best-efforts", title: "Best efforts", hint: "Your fastest times over set distances", section: "cardio", module: "cardio", defaultRange: "All", daily: false },
];

export const METRIC_BY_KEY = Object.fromEntries(METRICS.map(m => [m.key, m])) as Record<MetricKey, MetricDef>;

export const metricPath = (key: MetricKey, item?: string | null) =>
    METRIC_BY_KEY[key]?.path ?? `/insights/${key}${item ? `/${encodeURIComponent(item)}` : ""}`;
