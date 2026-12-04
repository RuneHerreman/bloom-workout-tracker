import { fetchFromServer } from "../../assets/js/data/apiClient.ts";
import type { PreferencesResponse, UpdatePreferencesBody } from "../../assets/js/data/apiTypes.ts";

export type Preferences = PreferencesResponse;
export type PreferencesPatch = UpdatePreferencesBody;

/**
 * What a new account starts with. Mirrors `UserPreferences.Default` on the server and is only used
 * until the real settings have loaded, so nothing flickers away on a normal account.
 */
export const DEFAULT_PREFERENCES: Preferences = {
    modules: { cardio: true, healthData: true, nutrition: true, trainingScience: true, goals: true, progressPhotos: true, leaderboard: true },
    feedback: {
        insights: true, mutedInsightTopics: [], predictions: true, prCelebrations: true,
        readinessCard: true, lastSessionPlaceholders: true, adjustedWeightSuggestions: false,
    },
    prompts: { sessionRpe: "Always", readinessCheckIn: "Never" },
    loggingAids: { quickLog: true, voiceLogging: true },
    notifications: { weeklyRecapEmail: false, monthlyRecapEmail: false, yearInReviewEmail: false, goalReached: true, connectionProblems: true },
    privacy: { hideSensitiveNumbers: false, showOnLeaderboard: true },
};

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
