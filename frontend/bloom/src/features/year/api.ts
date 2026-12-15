import { fetchFromServer } from "../../assets/js/data/apiClient.ts";
import type { GoalProgress, PeriodMetrics, PeriodPr } from "../review/api.ts";

export interface YearTopExercise {
    exerciseId: string;
    name: string;
    sessions: number;
    sets: number;
}

export interface YearStreak {
    days: number;
    from: string | null;
    to: string | null;
}

export interface YearBestMonth {
    /** 1 to 12. */
    month: number;
    sessions: number;
    volumeKg: number;
}

export interface YearActiveDay {
    date: string;
    sessions: number;
}

export interface YearGoalWeeks {
    weeklyActiveDays: number;
    weeks: number;
    weeksReached: number;
}

/** The year's totals plus what only a year has. `previous` is the year before, up to today's date while this one is still going; `sessionsByMonth` has twelve numbers. */
export interface GetYearInReviewOutput {
    year: number;
    current: PeriodMetrics;
    previous: PeriodMetrics;
    trainingMinutes: number;
    topExercises: YearTopExercise[];
    prs: PeriodPr[];
    longestStreak: YearStreak;
    bestMonth: YearBestMonth | null;
    sessionsByMonth: number[];
    activeDays: YearActiveDay[];
    goal: GoalProgress | null;
    goalWeeks: YearGoalWeeks | null;
}


export type YearInReview = GetYearInReviewOutput;

const cache = new Map<number, Promise<YearInReview>>();

/** The story of a calendar year. A year that is over doesn't change, so it's kept for the session; this year is always fetched fresh. */
export function getYearInReview(year: number): Promise<YearInReview> {
    const request = () => fetchFromServer<YearInReview>(`review/year/${year}`, "GET");
    if (year >= new Date().getFullYear()) return request();

    let hit = cache.get(year);
    if (!hit) {
        hit = request().catch(e => { cache.delete(year); throw e; });
        cache.set(year, hit);
    }
    return hit;
}

/** The year worth looking back on: this one, or in January the one that just ended. */
export const recapYear = (now: Date) => now.getMonth() === 0 ? now.getFullYear() - 1 : now.getFullYear();

/** Mid-December to mid-January, when everyone looks back: the dashboard points at the review then. */
export const isRecapSeason = (now: Date) =>
    (now.getMonth() === 11 && now.getDate() >= 15) || (now.getMonth() === 0 && now.getDate() <= 15);
