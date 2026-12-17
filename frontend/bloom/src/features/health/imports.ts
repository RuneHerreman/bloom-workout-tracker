import { API_BASE_URL, fetchFromServer, type ApiError } from "../../assets/js/data/apiClient.ts";
import {t} from "../../i18n/index.ts";

export interface HealthImport { source: string; displayName: string; steps: number; sleep: number; heart: number; body: number }

export const ARCHIVES = [
    { source: "apple-health", label: t("Apple Health") },
    { source: "google-takeout", label: t("Google Takeout (Fitbit)") },
] as const;

/** Sends the file itself as the body: it can be hundreds of MB. */
export async function uploadHealthArchive(file: File): Promise<HealthImport> {
    const zone = encodeURIComponent(Intl.DateTimeFormat().resolvedOptions().timeZone);
    const response = await fetch(`${API_BASE_URL}health/imports?timeZone=${zone}`,
        { method: "POST", credentials: "include", headers: { "Content-Type": "application/zip" }, body: file })
        .catch(() => { throw { failure: true, error: t("The upload was interrupted. Check your connection and try again.") } satisfies ApiError; });
    const json = await response.json().catch(() => null) as (HealthImport & { error?: string; detail?: string }) | null;
    if (!response.ok || !json) throw { failure: true, error: json?.error ?? json?.detail ?? t("Couldn't import this file."), status: response.status } satisfies ApiError;
    return json;
}

export const removeHealthArchiveData = (source: string) =>
    fetchFromServer<{ removed: number }>(`health/imports/${source}`, "DELETE");
