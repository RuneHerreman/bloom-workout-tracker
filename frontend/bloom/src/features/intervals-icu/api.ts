import { fetchFromServer } from "../../assets/js/data/apiClient.ts";
import type { EverydayRuleData, InboxMode } from "../google-health/api.ts";
import { forgetLogs } from "../logbook/api.ts";
import type { InboxRules } from "../profile/SourceInboxRules.tsx";

/** Why planned rides don't reach the calendar there: it refused (connect again), or it failed (tried again within the hour); null when nothing is wrong. */
export type PublishProblem = "AccessRefused" | "Failed" | null;

export interface GetIntervalsIcuStatusResponse {
    /** This Bloom instance has an intervals.icu app, so people can connect by signing in there. */
    signInAvailable: boolean;
    /** People can connect with their own API key. */
    apiKeyAvailable: boolean;
    connected: boolean;
    athleteName: string | null;
    connectedAt: string | null;
    /** What happens to the activities it reports: wait in the inbox, be logged by the rules, or not be fetched. */
    inboxMode: InboxMode;
    inboxMinMinutes: number;
    inboxCategories: string[];
    everydayRules?: EverydayRuleData[];
    publishProblem: PublishProblem;
}

export interface SyncIntervalsIcuResponse {
    /** New activities: logged by a rule or waiting in the inbox. */
    imported: number;
    /** Null when the planned rides were sent. */
    publishProblem: PublishProblem;
}

export function getIntervalsIcuStatus(): Promise<GetIntervalsIcuStatusResponse> {
    return fetchFromServer<GetIntervalsIcuStatusResponse>("intervals-icu/status", "GET");
}

export async function getIntervalsIcuAuthUrl(): Promise<string> {
    return (await fetchFromServer<{ url: string }>("intervals-icu/auth-url", "GET")).url;
}

export interface ConnectIntervalsIcuWithKeyBody {
    apiKey: string;
}

export async function connectIntervalsIcuWithKey(apiKey: string): Promise<void> {
    await fetchFromServer<unknown>("intervals-icu/api-key", "PUT", { apiKey } satisfies ConnectIntervalsIcuWithKeyBody);
}

export async function syncIntervalsIcu(): Promise<SyncIntervalsIcuResponse> {
    const result = await fetchFromServer<SyncIntervalsIcuResponse>("intervals-icu/sync", "POST");
    if (result.imported > 0) forgetLogs();
    return result;
}

export async function setIntervalsIcuInboxRules(rules: InboxRules): Promise<void> {
    await fetchFromServer<unknown>("intervals-icu/inbox-rules", "PUT", rules);
}

/** Imported workouts stay. */
export async function disconnectIntervalsIcu(): Promise<void> {
    await fetchFromServer<unknown>("intervals-icu/disconnect", "DELETE");
}
