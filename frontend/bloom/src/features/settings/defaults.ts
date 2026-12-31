import type { PreferencesResponse } from "./types.ts";

/**
 * What a new account starts with. Mirrors `UserPreferences.Default` on the server and is only used
 * until the real settings have loaded, so nothing flickers away on a normal account.
 * Kept free of runtime imports so the e2e setup (plain Node) can read it too.
 */
export const DEFAULT_PREFERENCES: PreferencesResponse = {
    modules: { cardio: true, healthData: true, nutrition: true, trainingScience: true, goals: true, progressPhotos: true, leaderboard: true, programs: true, everydayActivity: true, sickDays: true },
    feedback: {
        insights: true, mutedInsightTopics: [], predictions: true, prCelebrations: true,
        readinessCard: true, lastSessionPlaceholders: true, adjustedWeightSuggestions: false, expenditureEstimate: true, energyBalance: true, weeklyCheckIn: true, nutrientTargets: true, trainingDayTargets: true, stepAdjustedTargets: false, substituteHeartRate: true, fillHeartRateGaps: false, setHeartRate: false, foodSuggestions: true, mealIdeas: true, vo2MaxEstimate: true, sleepTiming: true, unusualNights: false, lastingChanges: true, readinessSwaps: true, recoverySpeed: "Normal", peerComparison: false, templateWeightSuggestions: false, cardioFuel: true,
    },
    prompts: { sessionRpe: "Always", readinessCheckIn: "Never", askAboutSickDays: false },
    loggingAids: { quickLog: true, voiceInput: true, recentFoodsFirst: true, detailedNutrients: true, foodTimelineFrom: 6, foodTimelineTo: 23, mealsPerDay: 0, foodCountries: [], describeMeal: false, trackDistance: true, waterTracking: true, waterGoalMl: 2000, loadStyle: "TopSetBackOff", backOffPercent: 10, warmUpSets: "Auto", everydayInLogbook: false },
    notifications: { weeklyRecapEmail: false, monthlyRecapEmail: false, yearInReviewEmail: false, checkInEmail: false, goalReached: true, connectionProblems: false },
    privacy: { hideSensitiveNumbers: false, showOnLeaderboard: false },
    dashboard: { hiddenCards: ["KeyLifts", "TrainingFocus"], pinnedCards: [], cardOrder: [], rings: ["Calories", "Training", "Sleep"], todayStyle: "Rings" },
};
