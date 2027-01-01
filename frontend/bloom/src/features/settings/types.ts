export type PromptFrequency = "Always" | "TemplateSessionsOnly" | "Never";

export type InsightTopic = "Sleep" | "Hrv" | "CheckIn" | "Weather" | "Load" | "Nutrition" | "Readiness" | "Movement";

export type DashboardCard = "UpNext" | "Workouts" | "Volume" | "Records" | "WeekStreak" | "EstimatedOneRepMax" | "Effort"
    | "TrainingDays" | "FoodLogging" | "WeighIns"
    | "Calories" | "Protein" | "Carbs" | "Fat" | "Expenditure" | "EnergyBalance" | "ProteinPerKg"
    | "WeightTrend" | "Sleep" | "Steps" | "RestingHeartRate" | "Hrv"
    | "YearCalendar" | "TechniqueNotes" | "RecentWorkouts" | "KeyLifts" | "TrainingFocus" | "Goals" | "NextRace";
export type DashboardRing = "Calories" | "Training" | "Protein" | "Sleep" | "Steps";
export type DashboardTodayStyle = "Rings" | "Bars";
export type RecoverySpeed = "Faster" | "Normal" | "Slower";
export type LoadStyle = "TopSetBackOff" | "SameRir";
export type WarmUpSets = "Auto" | "TemplateOnly" | "Off";

/** Every setting, grouped the way the settings page shows them. */
export interface PreferencesResponse {
    modules: { cardio: boolean; healthData: boolean; nutrition: boolean; trainingScience: boolean; goals: boolean; progressPhotos: boolean; leaderboard: boolean; programs: boolean; everydayActivity: boolean; sickDays: boolean };
    feedback: {
        insights: boolean;
        mutedInsightTopics: InsightTopic[];
        predictions: boolean;
        prCelebrations: boolean;
        readinessCard: boolean;
        lastSessionPlaceholders: boolean;
        adjustedWeightSuggestions: boolean;
        expenditureEstimate: boolean;
        energyBalance: boolean;
        weeklyCheckIn: boolean;
        nutrientTargets: boolean;
        trainingDayTargets: boolean;
        stepAdjustedTargets: boolean;
        substituteHeartRate: boolean;
        fillHeartRateGaps: boolean;
        setHeartRate: boolean;
        vo2MaxEstimate: boolean;
        sleepTiming: boolean;
        unusualNights: boolean;
        lastingChanges: boolean;
        readinessSwaps: boolean;
        peerComparison: boolean;
        foodSuggestions: boolean;
        cardioFuel: boolean;
        mealIdeas: boolean;
        recoverySpeed: RecoverySpeed;
        templateWeightSuggestions: boolean;
    };
    prompts: { sessionRpe: PromptFrequency; readinessCheckIn: PromptFrequency; askAboutSickDays: boolean };
    loggingAids: { quickLog: boolean; voiceInput: boolean; recentFoodsFirst: boolean; detailedNutrients: boolean; foodTimelineFrom: number; foodTimelineTo: number; mealsPerDay: number; foodCountries: string[]; describeMeal: boolean; trackDistance: boolean; waterTracking: boolean; waterGoalMl: number; loadStyle: LoadStyle; backOffPercent: number; warmUpSets: WarmUpSets; everydayInLogbook: boolean };
    notifications: { weeklyRecapEmail: boolean; monthlyRecapEmail: boolean; yearInReviewEmail: boolean; checkInEmail: boolean; goalReached: boolean; connectionProblems: boolean };
    privacy: { hideSensitiveNumbers: boolean; showOnLeaderboard: boolean };
    /** Changed by editing the dashboard itself, not on the settings page. */
    dashboard: { hiddenCards: DashboardCard[]; pinnedCards: DashboardCard[]; cardOrder: DashboardCard[]; rings: DashboardRing[]; todayStyle: DashboardTodayStyle };
}

type PatchOf<T> = { [G in keyof T]?: { [K in keyof T[G]]?: T[G][K] | null } | null };

/** PATCH /users/me/preferences: only the settings to change. */
export type UpdatePreferencesBody = PatchOf<PreferencesResponse>;


export type Preferences = PreferencesResponse;
export type PreferencesPatch = UpdatePreferencesBody;

