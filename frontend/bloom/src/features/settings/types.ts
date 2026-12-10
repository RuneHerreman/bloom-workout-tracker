export type PromptFrequency = "Always" | "TemplateSessionsOnly" | "Never";

export type InsightTopic = "Sleep" | "Hrv" | "CheckIn" | "Weather" | "Load";

/** Every setting, grouped the way the settings page shows them. */
export interface PreferencesResponse {
    modules: { cardio: boolean; healthData: boolean; nutrition: boolean; trainingScience: boolean; goals: boolean; progressPhotos: boolean; leaderboard: boolean };
    feedback: {
        insights: boolean;
        mutedInsightTopics: InsightTopic[];
        predictions: boolean;
        prCelebrations: boolean;
        readinessCard: boolean;
        lastSessionPlaceholders: boolean;
        adjustedWeightSuggestions: boolean;
        expenditureEstimate: boolean;
        weeklyCheckIn: boolean;
        nutrientTargets: boolean;
        trainingDayTargets: boolean;
    };
    prompts: { sessionRpe: PromptFrequency; readinessCheckIn: PromptFrequency };
    loggingAids: { quickLog: boolean; voiceLogging: boolean; recentFoodsFirst: boolean; detailedNutrients: boolean; foodTimelineFrom: number; foodTimelineTo: number };
    notifications: { weeklyRecapEmail: boolean; monthlyRecapEmail: boolean; yearInReviewEmail: boolean; checkInEmail: boolean; goalReached: boolean; connectionProblems: boolean };
    privacy: { hideSensitiveNumbers: boolean; showOnLeaderboard: boolean };
}

type PatchOf<T> = { [G in keyof T]?: { [K in keyof T[G]]?: T[G][K] | null } | null };

/** PATCH /users/me/preferences: only the settings to change. */
export type UpdatePreferencesBody = PatchOf<PreferencesResponse>;


export type Preferences = PreferencesResponse;
export type PreferencesPatch = UpdatePreferencesBody;

