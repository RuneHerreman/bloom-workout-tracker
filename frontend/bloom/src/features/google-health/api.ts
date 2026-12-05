import { fetchFromServer } from "../../assets/js/data/apiClient.ts";
import type { GoogleHealthStatus, GoogleHealthSyncResult } from "../../assets/js/data/apiTypes.ts";
import { forgetHealth } from "../health/api.ts";

export type { GoogleHealthStatus };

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
