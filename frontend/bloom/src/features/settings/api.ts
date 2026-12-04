import { fetchFromServer } from "../../assets/js/data/apiClient.ts";
import type { PreferencesResponse, UpdatePreferencesBody } from "../../assets/js/data/apiTypes.ts";

export type Preferences = PreferencesResponse;
export type PreferencesPatch = UpdatePreferencesBody;

export function getPreferences(): Promise<Preferences> {
    return fetchFromServer<Preferences>("users/me/preferences", "GET");
}

/** Changes only the settings in `patch`; resolves with every setting as saved. */
export function updatePreferences(patch: PreferencesPatch): Promise<Preferences> {
    return fetchFromServer<Preferences>("users/me/preferences", "PATCH", patch);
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
