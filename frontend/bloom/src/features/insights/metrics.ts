import type { Module } from "../../context/PreferencesContext.tsx";
import type { Bucket, RangeKey } from "./range.ts";
import {t} from "../../i18n/index.ts";

export type MetricKey =
    | "exercises" | "workouts" | "volume" | "effort" | "muscles" | "load"
    | "weight" | "body-fat"
    | "calories" | "macros" | "protein" | "protein-per-kg" | "expenditure" | "energy-balance"
    | "sleep" | "hrv" | "resting-hr" | "heart-rate" | "vo2-max" | "spo2" | "respiratory-rate" | "steps" | "active-minutes"
    | "cardio" | "best-efforts" | "routes" | "gear";

export type SectionKey = "training" | "body" | "nutrition" | "recovery" | "cardio";

export interface MetricDef {
    key: MetricKey;
    title: string;
    /** One line on the index tile and under the page title. */
    hint: string;
    section: SectionKey;
    module?: Module;
    /** The first view, where the number says most: a week for a daily habit, a month for one that jumps around night to night, a day for one that has a curve inside it. */
    defaultRange: RangeKey;
    /** Measured every day (weight, sleep): days stay the default averaging for longer. */
    daily: boolean;
    /** Only these averagings make sense (expenditure is weekly by nature). */
    buckets?: Bucket[];
    /** A page of its own elsewhere (the route explorer). */
    path?: string;
}

export const SECTIONS: { key: SectionKey; title: string; module?: Module }[] = [
    { key: "training", title: t("Training") },
    { key: "body", title: t("Body") },
    { key: "nutrition", title: t("Nutrition"), module: "nutrition" },
    { key: "recovery", title: t("Recovery"), module: "healthData" },
    { key: "cardio", title: t("Cardio"), module: "cardio" },
];

/** Every metric, in the order the index shows them. One page each; exercises and muscles pick an item on theirs. */
export const METRICS: MetricDef[] = [
    // One page for how much, how strong and how fast (#393). Volume and Cardio are its two totals, with a tile of their own.
    { key: "exercises", title: t("Exercises"), hint: t("Volume, PRs, distance and pace per exercise"), section: "training", defaultRange: "3M", daily: false },
    { key: "workouts", title: t("Workouts"), hint: t("Sessions against your weekly goal"), section: "training", defaultRange: "3M", daily: false },
    { key: "volume", title: t("Volume"), hint: t("Weight lifted: reps × kg"), section: "training", defaultRange: "3M", daily: false, path: "/insights/exercises/strength?show=volume" },
    { key: "muscles", title: t("Muscle volume"), hint: t("Working sets per body area"), section: "training", defaultRange: "3M", daily: false },
    { key: "effort", title: t("Effort"), hint: t("Average reps in reserve: lower is harder"), section: "training", defaultRange: "3M", daily: false },
    { key: "load", title: t("Training load"), hint: t("Fitness, fatigue and form"), section: "training", module: "trainingScience", defaultRange: "3M", daily: true },
    { key: "gear", title: t("Gear"), hint: t("What your shoes, bike and belt have done"), section: "training", defaultRange: "1Y", daily: false },
    { key: "weight", title: t("Weight trend"), hint: t("Smoothed trend and scale weight"), section: "body", defaultRange: "3M", daily: true },
    { key: "body-fat", title: t("Body fat"), hint: t("Your body fat readings"), section: "body", defaultRange: "1Y", daily: true },
    { key: "calories", title: t("Calories"), hint: t("Daily intake against your target"), section: "nutrition", module: "nutrition", defaultRange: "1W", daily: true },
    { key: "macros", title: t("Macros"), hint: t("Protein, fat and carbs per day"), section: "nutrition", module: "nutrition", defaultRange: "1W", daily: true },
    { key: "protein", title: t("Protein"), hint: t("Grams per day against your target"), section: "nutrition", module: "nutrition", defaultRange: "1W", daily: true },
    { key: "protein-per-kg", title: t("Protein per kg"), hint: t("Grams per kg of body weight"), section: "nutrition", module: "nutrition", defaultRange: "1W", daily: true },
    { key: "expenditure", title: t("Expenditure"), hint: t("What Bloom thinks you burn a day"), section: "nutrition", module: "nutrition", defaultRange: "3M", daily: false, buckets: ["Week", "Month"] },
    { key: "energy-balance", title: t("Energy balance"), hint: t("What you burned against what you ate"), section: "nutrition", module: "nutrition", defaultRange: "1W", daily: false },
    { key: "sleep", title: t("Sleep"), hint: t("Time asleep per night"), section: "recovery", module: "healthData", defaultRange: "1W", daily: true },
    { key: "hrv", title: "HRV", hint: t("Heart rate variability overnight"), section: "recovery", module: "healthData", defaultRange: "1M", daily: true },
    { key: "resting-hr", title: t("Resting heart rate"), hint: t("Beats per minute at rest"), section: "recovery", module: "healthData", defaultRange: "1M", daily: true },
    { key: "heart-rate", title: t("Heart rate"), hint: t("Every reading, averaged per day"), section: "recovery", module: "healthData", defaultRange: "1D", daily: true },
    { key: "vo2-max", title: t("VO2 max"), hint: t("Cardio fitness estimate"), section: "recovery", module: "healthData", defaultRange: "3M", daily: true },
    { key: "spo2", title: t("Blood oxygen"), hint: t("Average SpO2 per day"), section: "recovery", module: "healthData", defaultRange: "1M", daily: true },
    { key: "respiratory-rate", title: t("Respiratory rate"), hint: t("Breaths per minute"), section: "recovery", module: "healthData", defaultRange: "1M", daily: true },
    { key: "steps", title: t("Steps"), hint: t("Steps per day"), section: "recovery", module: "healthData", defaultRange: "1W", daily: true },
    { key: "active-minutes", title: t("Active minutes"), hint: t("Moderate and vigorous movement per week"), section: "recovery", module: "healthData", defaultRange: "3M", daily: false },
    { key: "cardio", title: t("Cardio"), hint: t("Distance, time and pace per activity"), section: "cardio", module: "cardio", defaultRange: "3M", daily: false, path: "/insights/exercises/cardio" },
    { key: "routes", title: t("Routes"), hint: t("Every GPS track on one map"), section: "cardio", module: "cardio", defaultRange: "All", daily: false, path: "/insights/routes" },
    { key: "best-efforts", title: t("Best efforts"), hint: t("Your fastest times over set distances"), section: "cardio", module: "cardio", defaultRange: "All", daily: false },
];

export const METRIC_BY_KEY = Object.fromEntries(METRICS.map(m => [m.key, m])) as Record<MetricKey, MetricDef>;

export const metricPath = (key: MetricKey, item?: string | null) =>
    METRIC_BY_KEY[key]?.path ?? `/insights/${key}${item ? `/${encodeURIComponent(item)}` : ""}`;

/** The last night itself, for a link that shows that night's number. */
export const lastNightPath = () => `${metricPath("sleep")}?range=1D`;

/** A lift's strength over the last year, or that of the lift done most. */
export const strengthPath = (exerciseId: string | null | undefined, show: "heaviest" | "e1rm") => `${metricPath("exercises", exerciseId)}?show=${show}&range=1Y`;
