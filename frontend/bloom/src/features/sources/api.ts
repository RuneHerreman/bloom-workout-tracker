import { fetchFromServer } from "../../assets/js/data/apiClient.ts";
import { invalidateSwr } from "../../utils/swrCache.ts";
import { forgetLogs } from "../logbook/api.ts";
import { rememberStravaReconnect } from "../strava/api.ts";

export interface SourceToReconnectResponse {
    source: string;
    message: string;
}

export interface SyncConnectedSourcesResponse {
    /** Workouts brought in, from any source. */
    activities: number;
    /** Steps, nights, heart readings, weigh-ins and meals brought in. */
    healthRecords: number;
    reconnect: SourceToReconnectResponse[];
}

/**
 * Brings every connected app up to date; the server only asks a source that is due (every few minutes, or every
 * 6 hours while it pushes). Usually nothing comes in, so cached pages stay as they are unless something did.
 */
export async function syncConnectedSources(): Promise<SyncConnectedSourcesResponse> {
    const result = await fetchFromServer<SyncConnectedSourcesResponse>("sources/sync", "POST", undefined, { invalidates: false });
    rememberStravaReconnect(result.reconnect.find(r => r.source === "strava")?.message ?? null);
    if (result.activities > 0) forgetLogs();
    if (result.activities + result.healthRecords > 0) invalidateSwr();
    return result;
}

/** How often coming back to the app asks again; the server throttles each source too, this just saves the request. */
const RESUME_INTERVAL_MS = 5 * 60 * 1000;

/**
 * Syncs now and whenever the app comes back to the front (an installed app stays open for days, so "on open" alone
 * would rarely happen). Returns a stop function.
 */
export function startSourceSync(): () => void {
    let last = 0;
    const run = () => {
        if (Date.now() - last < RESUME_INTERVAL_MS) return;
        last = Date.now();
        syncConnectedSources().catch(() => { last = 0; });
    };
    const onVisible = () => { if (document.visibilityState === "visible") run(); };
    run();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", run);
    return () => {
        document.removeEventListener("visibilitychange", onVisible);
        window.removeEventListener("online", run);
    };
}
