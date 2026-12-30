import { fetchFromServer } from "../../assets/js/data/apiClient.ts";
import type { EverydayRuleData, InboxMode } from "../google-health/api.ts";
import type { InboxRules } from "../profile/SourceInboxRules.tsx";

export interface StravaStatus {
    connected: boolean;
    athleteName: string | null;
    connectedAt: string | null;
    /** What happens to the activities Strava reports: wait in the inbox, be logged by the rules, or not be fetched. */
    inboxMode: InboxMode;
    inboxMinMinutes: number;
    inboxCategories: string[];
    everydayRules?: EverydayRuleData[];
}

export async function getStravaStatus(): Promise<StravaStatus> {
    return fetchFromServer<StravaStatus>("strava/status", "GET");
}

export async function setStravaInboxRules(rules: InboxRules): Promise<void> {
    await fetchFromServer<unknown>("strava/inbox-rules", "PUT", rules);
}

export async function getStravaAuthUrl(): Promise<string> {
    const res = await fetchFromServer<{ url: string }>("strava/auth-url", "GET");
    return res.url;
}

export async function disconnectStrava(): Promise<void> {
    await fetchFromServer<void>("strava/disconnect", "DELETE");
}

export async function importStravaHistory(): Promise<{ imported: number }> {
    return fetchFromServer<{ imported: number }>("strava/import", "POST");
}

const RECONNECT_KEY = "bloom.strava.reconnect";

/** Strava refused Bloom's access at the last sync: what it said, for the connection card. Null when all is well. */
export function stravaReconnectReason(): string | null {
    try { return localStorage.getItem(RECONNECT_KEY); } catch { return null; }
}

/** What the last sync said about Strava's access: a reason to show "Reconnect", or null when Strava answered. */
export function rememberStravaReconnect(reason: string | null): void {
    try {
        if (reason) localStorage.setItem(RECONNECT_KEY, reason);
        else localStorage.removeItem(RECONNECT_KEY);
    } catch { /* private mode */ }
}
