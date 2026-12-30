import { fetchFromServer, peek, remember } from "../../assets/js/data/apiClient.ts";
import type { Bucket } from "./range.ts";
import type { WorkoutKind } from "../logbook/api.ts";
import type { BestEffort } from "../activity/bestEfforts.ts";
import type { InsightTopic } from "../settings/types.ts";

// The series behind the Insights graphs (dates yyyy-MM-dd, UTC days, weeks from Monday). Checked against openapi.json.

export interface TrainingPoint {
    start: string;
    workouts: number;
    activeDays: number;
    sets: number;
    volumeKg: number;
    avgRir: number | null;
    records: number;
}

export interface GetTrainingSeriesOutput {
    from: string;
    to: string;
    bucket: Bucket;
    weeklyGoal: number;
    points: TrainingPoint[];
}

export interface LiftSummary {
    exerciseId: string;
    name: string;
    sessions: number;
    currentE1rmKg: number;
    changePct: number | null;
    spark: number[];
}

export interface LiftSession {
    workoutId: string;
    date: string;
    e1rmKg: number;
    heaviestKg: number;
    repsAtHeaviest: number;
    sets: number;
    volumeKg: number;
    isRecord: boolean;
}

export interface GetLiftSeriesOutput {
    from: string;
    to: string;
    lifts: LiftSummary[];
    selected: string | null;
    sessions: LiftSession[];
}

export interface MuscleSummary {
    muscle: string;
    sets: number;
    setsPerWeek: number;
}

export interface MusclePoint {
    start: string;
    sets: number;
}

export interface GetMuscleSeriesOutput {
    from: string;
    to: string;
    bucket: Bucket;
    muscles: MuscleSummary[];
    selected: string | null;
    points: MusclePoint[];
}

// One exercise, or all strength or all cardio: how much of it was done, with training and everyday activity apart (#393).

export type ExerciseMeasure = "Strength" | "Cardio";
export interface ExerciseSeriesItem { exerciseId: string; name: string; measure: ExerciseMeasure; sessions: number; lastDay: string }
export interface ExerciseAmount { sessions: number; sets: number; volumeKg: number; distanceKm: number; minutes: number; paceSecPerKm: number | null }
export interface ExercisePoint { start: string; all: ExerciseAmount; training: ExerciseAmount; everyday: ExerciseAmount }
export interface ExerciseSession {
    workoutId: string;
    exerciseId: string;
    date: string;
    kind: WorkoutKind;
    sets: number;
    volumeKg: number;
    distanceKm: number;
    minutes: number;
    paceSecPerKm: number | null;
}
export interface GetExerciseSeriesOutput {
    from: string;
    to: string;
    bucket: Bucket;
    exercises: ExerciseSeriesItem[];
    /** Null for a total, or when nothing was ever logged. */
    selected: string | null;
    measure: ExerciseMeasure | null;
    hasEveryday: boolean;
    points: ExercisePoint[];
    sessions: ExerciseSession[];
}

// The Insights index in one call: just what its tiles draw. A section is null when its module or setting is off.

export interface OverviewWeek { workouts: number; volumeKg: number; avgRir: number | null }
export interface OverviewLift { exerciseId: string; name: string; currentE1rmKg: number; spark: number[] }
export interface OverviewMuscle { muscle: string; sets: number; setsPerWeek: number }
export interface OverviewTraining {
    weeklyGoal: number;
    weeks: OverviewWeek[];
    monthlyRecords: number[];
    lift: OverviewLift | null;
    muscles: OverviewMuscle[];
}
export interface OverviewBodyStats { trendKg: number | null; weightLine: number[]; weightDots: number[]; bodyFat: number[] }
export interface OverviewCardio { weeklyKm: number[]; best: BestEffort | null; bestSport: string | null; bestProgression: number[] }
export interface OverviewHealth { sleepMin: (number | null)[]; hrv: (number | null)[]; restingHr: (number | null)[]; steps: (number | null)[]; heartRate: (number | null)[]; vo2Max: (number | null)[]; spO2: (number | null)[]; respiratory: (number | null)[]; sleepStages: (OverviewSleepStages | null)[]; vo2MaxEstimate: Vo2MaxEstimate | null; activeMinutes: (number | null)[] }
/** VO2 max worked out from one run's best effort; `date` is that run's day. */
export interface Vo2MaxEstimate { value: number; workoutId: string; date: string; label: string; durationS: number }
/** `estimate` is null when switched off, when a watch sent a value in the same 90 days, or without a long enough run. */
export interface GetVo2MaxEstimateOutput { enabled: boolean; hasWatchValue: boolean; estimate: Vo2MaxEstimate | null }
export const getVo2MaxEstimate = (today: string) => fetchFromServer<GetVo2MaxEstimateOutput>(`insights/vo2-max-estimate?today=${today}`, "GET");
/** One night's minutes per stage; null when the source has no stages for it. */
export interface OverviewSleepStages { deepMin: number; lightMin: number; remMin: number }
export interface OverviewFoodDay { logged: boolean; kcal: number; proteinG: number; fatG: number; carbsG: number }
export interface OverviewFood { days: OverviewFoodDay[]; targetKcal: number | null; targetProteinG: number | null }
export interface OverviewExpenditure { kcal: number; weekly: (number | null)[]; balance: (number | null)[] }
export interface GetInsightsOverviewOutput {
    training: OverviewTraining;
    loadFitness: number[] | null;
    body: OverviewBodyStats;
    cardio: OverviewCardio | null;
    health: OverviewHealth | null;
    food: OverviewFood | null;
    expenditure: OverviewExpenditure | null;
}

export const getInsightsOverview = (today: string) => fetchFromServer<GetInsightsOverviewOutput>(`insights/overview?today=${today}`, "GET");

export type TrainingSeries = GetTrainingSeriesOutput;
export type LiftSeries = GetLiftSeriesOutput;
export type MuscleSeries = GetMuscleSeriesOutput;

const cache = new Map<string, Promise<unknown>>();

/** Series are small and cached per query for the session; logging a workout reloads the app's data anyway. */
function cached<T>(path: string): Promise<T> {
    let p = cache.get(path) as Promise<T> | undefined;
    if (!p) {
        p = remember(fetchFromServer<T>(path, "GET"));
        p.catch(() => cache.delete(path));
        cache.set(path, p);
    }
    return p;
}

const query = (o: Record<string, string | null | undefined>) =>
    Object.entries(o).filter(([, v]) => v != null && v !== "").map(([k, v]) => `${k}=${encodeURIComponent(v!)}`).join("&");

/** Forget every cached series (after logging or editing a workout). */
export function forgetSeries(): void {
    cache.clear();
}

export const trainingPath = (from: string | null, to: string, bucket: Bucket) => `insights/training?${query({ from, to, bucket })}`;
export const liftsPath = (exerciseId: string | null, from: string | null, to: string) => `insights/lifts?${query({ exerciseId, from, to })}`;
export const exercisesPath = (exerciseId: string | null, total: ExerciseMeasure | null, from: string | null, to: string, bucket: Bucket) =>
    `insights/exercises?${query({ exerciseId, total, from, to, bucket })}`;
export const musclesPath = (muscle: string | null, from: string | null, to: string, bucket: Bucket) => `insights/muscles?${query({ muscle, from, to, bucket })}`;

export const getTrainingSeries = (from: string | null, to: string, bucket: Bucket) => cached<TrainingSeries>(trainingPath(from, to, bucket));
export const getLiftSeries = (exerciseId: string | null, from: string | null, to: string) => cached<LiftSeries>(liftsPath(exerciseId, from, to));
export const getExerciseSeries = (exerciseId: string | null, total: ExerciseMeasure | null, from: string | null, to: string, bucket: Bucket) =>
    cached<GetExerciseSeriesOutput>(exercisesPath(exerciseId, total, from, to, bucket));
export const getMuscleSeries = (muscle: string | null, from: string | null, to: string, bucket: Bucket) => cached<MuscleSeries>(musclesPath(muscle, from, to, bucket));

/** A series already loaded this session, so a page can draw at once on Back. */
export function peekSeries<T>(path: string): T | undefined {
    return peek(cache.get(path) as Promise<T> | undefined ?? null);
}

// Training load (#87): daily session-RPE load with fitness, fatigue and form.

export interface TrainingLoadDay {
    /** yyyy-MM-dd */
    date: string;
    /** 0 on a rest day, null when the day's sessions have no load. */
    load: number | null;
    /** The part of `load` that is estimated from heart rate (everyday activity); 0 when none. */
    estimatedLoad: number;
    /** Null before the first session with a load. */
    fitness: number | null;
    fatigue: number | null;
    /** Null in the first four weeks. */
    form: number | null;
    /** Sessions that day without a load. */
    missing: number;
    trimp: number | null;
}

export interface LoadCoverage {
    sessions: number;
    notRated: number;
    noLength: number;
    estimatedLength: number;
    /** Everyday activities whose effort was estimated from heart rate; not part of `sessions`. */
    estimatedEffort: number;
}

export interface TrainingLoadData {
    days: TrainingLoadDay[];
    fitnessDays: number;
    fatigueDays: number;
    minutesPerSet: number;
    building: boolean;
    dataDays: number;
    /** How much fitness changed over the last 7 days. */
    ramp: number | null;
    coverage: LoadCoverage;
    trimpMethod: "Banister" | "Edwards" | null;
    heartRateSessions: number;
}

export interface GetTrainingLoadOutput {
    /** Null when Training science is switched off. */
    load: TrainingLoadData | null;
}

/** `from` and `to`: yyyy-MM-dd, inclusive. Asked again every time, because every logged session changes it. */
export async function getTrainingLoad(from: string, to: string): Promise<TrainingLoadData | null> {
    return (await fetchFromServer<GetTrainingLoadOutput>(`training-load?from=${from}&to=${to}`, "GET")).load;
}

// Insights (#90, #91): what goes together with how someone performs.

export interface InsightPoint {
    date: string;
    /** Two groups: 1 or 0. Otherwise how far from its own trend, in `stepUnit`. */
    x: number;
    /** The performance, how far from its own trend, in `unit`. */
    y: number;
}

export interface InsightData {
    outcome: string;
    predictor: string;
    effect: number;
    low: number;
    high: number;
    unit: string;
    better: boolean;
    step: number | null;
    stepUnit: string | null;
    days: number;
    groupDays: number | null;
    from: string;
    to: string;
    method: string;
    topic: InsightTopic | null;
    useful: boolean | null;
    points: InsightPoint[];
    /** Weekly looks in a row it passed, 2 to 8. */
    weeks: number;
    /** Passed 8 weeks in a row; otherwise an early sign. */
    steady: boolean;
    /** It only just passed, so probably this many times too big (from 1.25; 3 means 3 or more); null when clear. */
    exaggeration: number | null;
}

export interface AssociationsData {
    state: string;
    days: number;
    neededDays: number;
    tested: number;
    insights: InsightData[];
    /** Per pair tested without an insight: the smallest link its data could have found. */
    detectable: DetectableInsight[];
    /** What running insights still need (#313), when there are enough runs: `RestingHr` and/or `MaxHr`. */
    runningNeeds: string[];
}

export interface DetectableInsight {
    outcome: string;
    predictor: string;
    /** Always positive, in `unit`. */
    effect: number;
    unit: string;
    step: number | null;
    stepUnit: string | null;
    topic: InsightTopic | null;
}

export interface GetAssociationsOutput {
    /** Null when Training science or Insights is switched off. */
    associations: AssociationsData | null;
}

export interface WorkoutInsightData {
    exerciseId: string;
    percent: number;
    spread: number;
    days: number;
    hrv: string | null;
}

export interface GetWorkoutInsightOutput {
    insight: WorkoutInsightData | null;
}

export interface SaveInsightFeedbackBody {
    outcome: string;
    predictor: string;
    useful: boolean | null;
    dismissal: { low: number; high: number; step: number | null } | null;
}

export const associationsPath = (today: string) => `insights/associations?${query({ today })}`;
export const getAssociations = (today: string) => cached<GetAssociationsOutput>(associationsPath(today));

export async function getWorkoutInsight(workoutId: string): Promise<WorkoutInsightData | null> {
    return (await fetchFromServer<GetWorkoutInsightOutput>(`insights/workouts/${workoutId}`, "GET")).insight;
}

/** Replaces what was said about this insight before; insights are asked for again the next time they're shown. */
export async function saveInsightFeedback(i: InsightData, useful: boolean | null, dismissed: boolean): Promise<void> {
    const body: SaveInsightFeedbackBody = {
        outcome: i.outcome, predictor: i.predictor, useful, dismissal: dismissed ? { low: i.low, high: i.high, step: i.step } : null,
    };
    await fetchFromServer("insights/associations/feedback", "PUT", body);
    for (const key of cache.keys()) if (key.startsWith("insights/associations")) cache.delete(key);
}
