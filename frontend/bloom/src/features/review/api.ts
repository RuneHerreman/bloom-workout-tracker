import { fetchFromServer } from "../../assets/js/data/apiClient.ts";
import { toIsoDate } from "./weeks.ts";

export interface MuscleGroupSets { muscleGroup: string; sets: number }

export interface CardioSummary { sessions: number; distanceKm: number; durationMinutes: number }

export interface HealthSummary {
    avgSleepMinutes: number | null;
    avgRestingHr: number | null;
    avgSteps: number | null;
    weightKg: number | null;
    weightChangeKg: number | null;
    /** Bigger than the usual day-to-day noise? Null: no tag. */
    weightChangeClear?: boolean | null;
}

/** One period's numbers; in `average` the counts are means, so they can have decimals. */
export interface PeriodMetrics {
    sessions: number;
    activeDays: number;
    sets: number;
    volumeKg: number;
    setsByMuscleGroup: MuscleGroupSets[];
    cardio: CardioSummary;
    health: HealthSummary;
}

export interface PeriodPr {
    exerciseId: string;
    exerciseName: string;
    weightKg: number;
    previousBestKg: number;
    date: string;
    /** The gain in estimated 1RM against the lift's usual noise. Null: no tag. */
    clearChange?: boolean | null;
}

export interface GoalProgress {
    weeklyActiveDays: number;
    periodTarget: number;
    activeDays: number;
    reached: boolean;
}

/** `average` is based on `averagePeriods` (0-4) periods; 0 means there is no history to compare with. */
export interface GetPeriodSummaryOutput {
    from: string;
    to: string;
    days: number;
    current: PeriodMetrics;
    previous: PeriodMetrics;
    average: PeriodMetrics;
    averagePeriods: number;
    prs: PeriodPr[];
    goal: GoalProgress | null;
}


export type PeriodSummary = GetPeriodSummaryOutput;

const cache = new Map<string, Promise<PeriodSummary>>();

/**
 * Review of the days from..to (yyyy-MM-dd, inclusive) against the period before and the four before that.
 * A period that is over doesn't change, so it's kept for the session; one still running is always fetched fresh.
 */
export function getPeriodSummary(from: string, to: string): Promise<PeriodSummary> {
    const request = () => fetchFromServer<PeriodSummary>(`review/period?from=${from}&to=${to}`, "GET");
    if (to >= toIsoDate(new Date())) return request();

    const key = `${from}|${to}`;
    let hit = cache.get(key);
    if (!hit) {
        hit = request().catch(e => { cache.delete(key); throw e; });
        cache.set(key, hit);
    }
    return hit;
}
