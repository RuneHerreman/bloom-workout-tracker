import { fetchFromServer } from "../../assets/js/data/apiClient.ts";
import { localToday } from "../body/api.ts";

// Goals with progress (#80). Not the nutrition goal (features/food), which sets the calorie targets.

export type GoalKind = "BodyWeight" | "BodyFat" | "Lift" | "CardioTime" | "Frequency" | "Distance";

export interface GoalPointData {
    /** yyyy-MM-dd; the first day of the week or month for a goal per week or month. */
    date: string;
    value: number;
    /** The smoothed line; null for totals. */
    trend: number | null;
}

export interface GoalProgressData {
    current: number | null;
    /** 0 to 1. */
    done: number;
    reachedOn: string | null;
    /** Null with too little recent data. */
    ratePerWeek: number | null;
    /** When it's reached if the trend goes on. */
    projectedOn: string | null;
    /** Weeks or months in a row so far. */
    periodsDone: number | null;
    points: GoalPointData[];
    /** For a lift: when it's likely reached; null when it's reached, too early to say, or Predictions are off. */
    eta?: GoalEtaData | null;
}

export interface GoalEtaData {
    /** OnTrend has dates; Later is more than 12 weeks away; NotOnTrend is flat or falling. */
    outlook: "OnTrend" | "Later" | "NotOnTrend";
    from: string | null;
    /** Null when it may take more than 12 weeks. */
    to: string | null;
}

export interface GoalData {
    id: string;
    kind: GoalKind;
    /** In kg, %, seconds, sessions a week or km a month, by kind. */
    target: number;
    exerciseId: string | null;
    /** Lift: for how many reps; null = the estimated one rep max. */
    reps: number | null;
    distanceKm: number | null;
    /** How many weeks or months in a row. */
    periods: number | null;
    startDate: string;
    startValue: number | null;
    deadline: string | null;
    status: "Active" | "Achieved" | "Missed" | "Archived";
    achievedOn: string | null;
    lowerIsBetter: boolean;
    /** Reached, and not seen yet. */
    announce: boolean;
    /** Null once archived. */
    progress: GoalProgressData | null;
}

export interface GetGoalsOutput {
    /** Null when Goals are switched off. */
    goals: GoalData[] | null;
}

export interface CreateGoalBody {
    kind: GoalKind;
    target: number;
    today: string;
    deadline?: string | null;
    exerciseId?: string | null;
    reps?: number | null;
    distanceKm?: number | null;
    periods?: number | null;
}

/** Asked again every time, because everything that's logged can change it. */
export async function getGoals(): Promise<GoalData[]> {
    return (await fetchFromServer<GetGoalsOutput>(`goals?today=${localToday()}`, "GET")).goals ?? [];
}

export const createGoal = (body: Omit<CreateGoalBody, "today">) =>
    fetchFromServer<{ id: string }>("goals", "POST", { ...body, today: localToday() } satisfies CreateGoalBody);

export const extendGoal = (id: string, deadline: string) =>
    fetchFromServer<void>(`goals/${id}/deadline`, "PUT", { deadline, today: localToday() });

export const archiveGoal = (id: string) => fetchFromServer<void>(`goals/${id}/archive`, "POST");
export const markGoalSeen = (id: string) => fetchFromServer<void>(`goals/${id}/seen`, "POST");
export const deleteGoal = (id: string) => fetchFromServer<void>(`goals/${id}`, "DELETE");
