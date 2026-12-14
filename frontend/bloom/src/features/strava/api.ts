import { fetchFromServer } from "../../assets/js/data/apiClient.ts";
import type { InboxMode } from "../google-health/api.ts";
import type { InboxRules } from "../profile/SourceInboxRules.tsx";

export interface StravaStatus {
    connected: boolean;
    athleteName: string | null;
    connectedAt: string | null;
    /** What happens to the activities Strava reports: wait in the inbox, be logged by the rules, or not be fetched. */
    inboxMode: InboxMode;
    inboxMinMinutes: number;
    inboxCategories: string[];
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

export async function syncStrava(): Promise<{ imported: number }> {
    try {
        const result = await fetchFromServer<{ imported: number }>("strava/sync", "POST");
        try { localStorage.removeItem(RECONNECT_KEY); } catch { /* private mode */ }
        return result;
    } catch (e) {
        // 409: the token was revoked or expired for good. Remember it so Profile → Connections can say "Reconnect".
        const err = e as { status?: number; error?: string };
        if (err.status === 409) try { localStorage.setItem(RECONNECT_KEY, err.error ?? "Reconnect Strava"); } catch { /* private mode */ }
        throw e;
    }
}
