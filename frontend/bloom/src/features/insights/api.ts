import { fetchFromServer, peek, remember } from "../../assets/js/data/apiClient.ts";
import type { Bucket } from "./range.ts";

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

export interface CardioActivitySummary {
    exerciseId: string;
    name: string;
    sessions: number;
    distanceKm: number;
    minutes: number;
}

export interface CardioPoint {
    start: string;
    sessions: number;
    distanceKm: number;
    minutes: number;
    paceSecPerKm: number | null;
}

export interface CardioSession {
    workoutId: string;
    exerciseId: string;
    date: string;
    distanceKm: number;
    minutes: number;
    paceSecPerKm: number | null;
}

export interface GetCardioSeriesOutput {
    from: string;
    to: string;
    bucket: Bucket;
    activities: CardioActivitySummary[];
    selected: string | null;
    points: CardioPoint[];
    sessions: CardioSession[];
}

export type TrainingSeries = GetTrainingSeriesOutput;
export type LiftSeries = GetLiftSeriesOutput;
export type MuscleSeries = GetMuscleSeriesOutput;
export type CardioSeries = GetCardioSeriesOutput;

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
export const musclesPath = (muscle: string | null, from: string | null, to: string, bucket: Bucket) => `insights/muscles?${query({ muscle, from, to, bucket })}`;
export const cardioPath = (exerciseId: string | null, from: string | null, to: string, bucket: Bucket) => `insights/cardio?${query({ exerciseId, from, to, bucket })}`;

export const getTrainingSeries = (from: string | null, to: string, bucket: Bucket) => cached<TrainingSeries>(trainingPath(from, to, bucket));
export const getLiftSeries = (exerciseId: string | null, from: string | null, to: string) => cached<LiftSeries>(liftsPath(exerciseId, from, to));
export const getMuscleSeries = (muscle: string | null, from: string | null, to: string, bucket: Bucket) => cached<MuscleSeries>(musclesPath(muscle, from, to, bucket));
export const getCardioSeries = (exerciseId: string | null, from: string | null, to: string, bucket: Bucket) => cached<CardioSeries>(cardioPath(exerciseId, from, to, bucket));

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
