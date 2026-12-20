import { forgetSessionPlans } from "../templates/api.ts";
import { fetchFromServer } from "../../assets/js/data/apiClient.ts";
import { currentLanguage, timeZone } from "../../i18n/index.ts";
import { offlineCache } from "../../offline/offlineCache.ts";
import type { Preferences, PreferencesPatch } from "./types.ts";
import { DEFAULT_PREFERENCES } from "./defaults.ts";

export interface SendTestEmailResponse {
    /** The address the test email went to. */
    recipient: string;
}

export async function getPreferences(): Promise<Preferences> {
    return withDefaults(await offlineCache.withFallback("preferences", () => fetchFromServer<Preferences>("users/me/preferences", "GET")));
}

/**
 * Fills settings the copy doesn't have from the defaults: a copy cached offline (or sent by an older server) can
 * predate a setting or a whole group (`dashboard`), and nothing should crash or flicker for that.
 */
export function withDefaults(prefs: Preferences): Preferences {
    const out = { ...DEFAULT_PREFERENCES } as Record<string, object>;
    for (const [group, values] of Object.entries(DEFAULT_PREFERENCES))
        out[group] = { ...values, ...((prefs as unknown as Record<string, object | undefined>)[group] ?? {}) };
    return out as unknown as Preferences;
}

/** Changes only the settings in `patch`; resolves with every setting as saved. */
export async function updatePreferences(patch: PreferencesPatch): Promise<Preferences> {
    // The time zone and language go along so emails arrive in this device's morning and language.
    const headers = { "X-Time-Zone": timeZone(), "Accept-Language": currentLanguage() };
    const saved = withDefaults(await fetchFromServer<Preferences>("users/me/preferences", "PATCH", patch, { headers }));
    // Suggested weights follow the settings (load style, warm-ups, …).
    forgetSessionPlans();
    return saved;
}

/** `prefs` with `patch` applied, for optimistic updates. */
export function applyPatch(prefs: Preferences, patch: PreferencesPatch): Preferences {
    const next = structuredClone(prefs) as unknown as Record<string, Record<string, unknown>>;
    for (const [group, values] of Object.entries(patch)) {
        if (!values) continue;
        for (const [key, value] of Object.entries(values)) {
            if (value !== null && value !== undefined) next[group][key] = value;
        }
    }
    return next as unknown as Preferences;
}

/** Mails a short test message to the signed-in user's own address. Rejects with the server's reason (e.g. no SMTP configured). */
export function sendTestEmail(): Promise<SendTestEmailResponse> {
    return fetchFromServer<SendTestEmailResponse>("email/test", "POST");
}
