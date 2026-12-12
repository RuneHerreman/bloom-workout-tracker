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
}

export type GoogleHealthStatus = GoogleHealthStatusResponse;

export interface SyncGoogleHealthResponse {
    steps: number;
    sleep: number;
    heart: number;
    body?: number;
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

/** Imported data stays unless `deleteData` is set. */
export async function disconnectGoogleHealth(deleteData: boolean): Promise<void> {
    await fetchFromServer<unknown>(`google-health/disconnect?deleteData=${deleteData}`, "DELETE");
    forgetHealth();
}
