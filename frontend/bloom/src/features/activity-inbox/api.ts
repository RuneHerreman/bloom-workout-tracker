import { fetchFromServer } from "../../assets/js/data/apiClient.ts";
import { forgetLogs, type WorkoutKind } from "../logbook/api.ts";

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

/** Logs the activity, as a workout unless `kind` says otherwise; returns the log's id. */
export async function acceptInboxActivity(id: string, kind: WorkoutKind = "Workout"): Promise<string> {
    const out = await fetchFromServer<AcceptInboxActivityOutput>(`activity-inbox/${id}/accept${kind === "Workout" ? "" : `?kind=${kind}`}`, "POST");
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

/** After a few activities you made everyday by hand: "always do this?" */
export interface EverydaySuggestionData {
    source: string;
    /** running, cycling, walking, swimming, strength or other. */
    category: string;
    maxMinutes: number;
    /** How many you made everyday by hand. */
    count: number;
}

export interface GetEverydaySuggestionOutput {
    suggestion: EverydaySuggestionData | null;
}

export interface AnswerEverydaySuggestionBody {
    source: string;
    category: string;
    maxMinutes: number;
    accept: boolean;
}

export async function getEverydaySuggestion(): Promise<EverydaySuggestionData | null> {
    return (await fetchFromServer<GetEverydaySuggestionOutput>("activity-inbox/everyday-suggestion", "GET")).suggestion;
}

/** Yes adds the rule; no is remembered, so it isn't asked again for this app and kind. */
export async function answerEverydaySuggestion({ source, category, maxMinutes }: EverydaySuggestionData, accept: boolean): Promise<void> {
    const body: AnswerEverydaySuggestionBody = { source, category, maxMinutes, accept };
    await fetchFromServer<unknown>("activity-inbox/everyday-suggestion", "POST", body);
}

/** Takes a dismissal back: the activity waits again. */
export async function reopenInboxActivity(id: string): Promise<void> {
    await fetchFromServer<unknown>(`activity-inbox/${id}/reopen`, "POST");
}
