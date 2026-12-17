import { fetchFromServer } from "../../assets/js/data/apiClient.ts";
import { forgetLogs } from "../logbook/api.ts";

/** A workout logged around the same time: the activity may be that one. */
export interface InboxOverlapData {
    workoutId: string;
    name: string;
    loggedAt: string;
}

export interface InboxActivityData {
    id: string;
    source: string;
    name: string;
    exercise: string;
    /** running, cycling, walking, swimming, strength or other. */
    category: string;
    startedAt: string;
    durationMinutes: number;
    distanceKm: number;
    avgHeartRate: number | null;
    kcal: number | null;
    overlaps: InboxOverlapData[];
    /** It comes with a GPS route (logged with it). */
    hasRoute?: boolean;
}

export interface GetActivityInboxOutput {
    items: InboxActivityData[];
}

export interface AcceptInboxActivityOutput {
    loggedWorkoutId: string;
}

export interface MergeInboxActivityBody {
    workoutId: string;
}

export async function getActivityInbox(): Promise<InboxActivityData[]> {
    return (await fetchFromServer<GetActivityInboxOutput>("activity-inbox", "GET")).items;
}

/** Logs the activity as a workout; returns the new workout's id. */
export async function acceptInboxActivity(id: string): Promise<string> {
    const out = await fetchFromServer<AcceptInboxActivityOutput>(`activity-inbox/${id}/accept`, "POST");
    forgetLogs();
    return out.loggedWorkoutId;
}

/** Says the activity is a workout that is already logged: no second one is made. */
export async function mergeInboxActivity(id: string, workoutId: string): Promise<void> {
    const body: MergeInboxActivityBody = { workoutId };
    await fetchFromServer<unknown>(`activity-inbox/${id}/merge`, "POST", body);
}

export async function dismissInboxActivity(id: string): Promise<void> {
    await fetchFromServer<unknown>(`activity-inbox/${id}/dismiss`, "POST");
}

/** Takes a dismissal back: the activity waits again. */
export async function reopenInboxActivity(id: string): Promise<void> {
    await fetchFromServer<unknown>(`activity-inbox/${id}/reopen`, "POST");
}
