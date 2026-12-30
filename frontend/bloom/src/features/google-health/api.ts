import { fetchFromServer } from "../../assets/js/data/apiClient.ts";
import { forgetHealth } from "../health/api.ts";

/** `available`: this Bloom instance has a Google OAuth client; without one there's nothing to connect. */
export interface GoogleHealthStatusResponse {
    available: boolean;
    connected: boolean;
    connectedAt: string | null;
    lastSyncedAt: string | null;
    /** New data arrives within a minute; otherwise once a day. */
    webhooks: boolean;
    /** What happens to workouts Google reports: wait in the inbox, be logged by the rules, or not be fetched. */
    exerciseMode?: InboxMode;
    /** With `Auto`: shorter workouts wait in the inbox. */
    exerciseMinMinutes?: number;
    /** With `Auto`: the kinds logged at once; empty means all. */
    exerciseCategories?: string[] | null;
    everydayRules?: EverydayRuleData[];
    /** Workouts waiting in the activity inbox. */
    pendingActivities?: number;
}

export type InboxMode = "Inbox" | "Auto" | "Off";

/** Activities of this kind up to this long become everyday activity by themselves. At most one per kind. */
export interface EverydayRuleData {
    category: string;
    maxMinutes: number;
}

export interface SetGoogleExerciseRulesBody {
    mode: InboxMode;
    minMinutes: number;
    categories: string[];
    /** Left out keeps them; empty clears them. */
    everydayRules?: EverydayRuleData[];
}

export type GoogleHealthStatus = GoogleHealthStatusResponse;

export interface SyncGoogleHealthResponse {
    steps: number;
    sleep: number;
    heart: number;
    body?: number;
    /** New workouts: logged by a rule or waiting in the inbox. */
    exercise?: number;
}

export type GoogleHealthSyncResult = SyncGoogleHealthResponse;



export function getGoogleHealthStatus(): Promise<GoogleHealthStatus> {
    return fetchFromServer<GoogleHealthStatus>("google-health/status", "GET");
}

export async function getGoogleHealthAuthUrl(): Promise<string> {
    return (await fetchFromServer<{ url: string }>("google-health/auth-url", "GET")).url;
}

export async function syncGoogleHealth(): Promise<GoogleHealthSyncResult> {
    const result = await fetchFromServer<GoogleHealthSyncResult>("google-health/sync", "POST");
    forgetHealth();
    return result;
}

export async function setGoogleExerciseRules(rules: SetGoogleExerciseRulesBody): Promise<void> {
    await fetchFromServer<unknown>("google-health/exercise-rules", "PUT", rules);
}

/** Imported data stays unless `deleteData` is set. */
export async function disconnectGoogleHealth(deleteData: boolean): Promise<void> {
    await fetchFromServer<unknown>(`google-health/disconnect?deleteData=${deleteData}`, "DELETE");
    forgetHealth();
}
