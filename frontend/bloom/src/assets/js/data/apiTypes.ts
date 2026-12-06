// Single source of truth for all API types — derived from OpenAPI spec bloommain--v1.yaml

import type { ExerciseType, DistanceUnit } from "../../../types.ts";

// ── Shared ────────────────────────────────────────────────────────────────────

export interface MonthlyVolumeResponse {
    year: number;
    month: number;
    maxWeight: number;
    weightUnit: string;
}

// ── Exercises ─────────────────────────────────────────────────────────────────

export interface Exercise {
    id: string;
    name: string;
    description: string;
    type: string;
    isCustom?: boolean;
    /** Areas ("Back") or muscles in them ("Lats"), from the muscle tree; each gets a full working set. */
    targetMuscles: string[];
}

export interface CustomExerciseBody {
    name: string;
    description: string;
    type: ExerciseType;
    targetMuscles: string[];
}

export interface ExercisePrResponse {
    exerciseId: string;
    exerciseName: string;
    exerciseType: string;
    targetMuscles: string[];
    weight: number;
    weightUnit: string;
}

export interface ExerciseVolumeResponse {
    exerciseId: string;
    exerciseName: string;
    exerciseType: string;
    targetMuscles: string[];
    monthlyVolume: MonthlyVolumeResponse[];
}

// ── Logged sets & exercises ───────────────────────────────────────────────────

export interface LoggedSet {
    type: string;
    order: number;
    duration: string | null;
    distance: number | null;
    distanceUnit: DistanceUnit | null;
    reps: number | null;
    weight: number | null;
    weightUnit: string | null;
    rir: number | null;
    /** Set type marker — warm-up, drop set, failure. Null/absent for a regular working set. */
    marker?: SetMarker | null;
    /**
     * Client-only: what you did last time, shown as greyed placeholders while logging.
     * An empty field takes this value when the log is saved; never sent to the server.
     */
    hint?: SetHint | null;
}

export interface SetHint {
    reps?: number | null;
    weight?: number | null;
    duration?: string | null;
    distance?: number | null;
}

export type SetMarker = "WarmUp" | "DropSet" | "Failure";

export type LoggedSetBody = LoggedSet;

/** Superset/circuit membership: the group's letter and the 1-based position inside it (A1, A2...). */
export interface ExerciseGroup {
    letter: string;
    position: number;
}

export interface LoggedExercise {
    exerciseId: string;
    order: number;
    gpxData: string | null;
    note?: string | null;
    gear?: string[];
    /** Null/absent = a normal exercise. */
    group?: ExerciseGroup | null;
    sets: LoggedSet[];
}

export interface LoggedExerciseBody {
    exerciseId: string;
    order: number;
    sets: LoggedSetBody[];
    gpxData?: string | null;
    note?: string | null;
    gear?: string[];
    group?: ExerciseGroup | null;
}

// ── Logged workouts ───────────────────────────────────────────────────────────

export interface LoggedWorkout {
    id: string;
    userId: string;
    loggedAt: string;
    name: string;
    note: string | null;
    /** Foster CR-10, 0-10. Null (or absent on old drafts) = not rated, never 0. */
    sessionRpe?: number | null;
    exercises: LoggedExercise[];
}

export interface CreateLoggedWorkoutBody {
    name: string;
    exercises: LoggedExerciseBody[];
    note?: string | null;
    loggedAt?: string | null;
    sessionRpe?: number | null;
    /** Made up by the client; a retry with the same one returns the workout it already created. */
    clientId?: string | null;
}

export interface CreateLoggedWorkoutResponse {
    loggedWorkoutId: string;
}

export interface UpdateLoggedWorkoutBody {
    name: string;
    loggedAt: string;
    exercises: LoggedExerciseBody[];
    note?: string | null;
    sessionRpe?: number | null;
}

export interface UpdateLoggedWorkoutResponse {
    loggedWorkoutId: string;
}

// ── Planned sets & exercises ──────────────────────────────────────────────────

export interface PlannedSet {
    type: ExerciseType;
    order: number;
    reps: number | null;
    duration: string | null;
    distance: number | null;
    distanceUnit: DistanceUnit | null;
}

export type PlannedSetBody = PlannedSet;

export interface TemplateExercise {
    exerciseId: string;
    order: number;
    note?: string | null;
    gear?: string[];
    /** Null/absent = a normal exercise. */
    group?: ExerciseGroup | null;
    sets: PlannedSet[];
}

export type TemplateExerciseBody = TemplateExercise;

// ── Workout templates ─────────────────────────────────────────────────────────

export interface WorkoutTemplate {
    id: string;
    userId: string;
    name: string;
    exercises: TemplateExercise[];
}

export interface CreateWorkoutTemplateBody {
    name: string;
    exercises: TemplateExerciseBody[];
}

export interface CreateWorkoutTemplateResponse {
    workoutTemplateId: string;
}

export interface UpdateWorkoutTemplateBody {
    name: string;
    exercises: TemplateExerciseBody[];
}

export interface UpdateWorkoutTemplateResponse {
    workoutTemplateId: string;
}

// ── Users ─────────────────────────────────────────────────────────────────────

export interface User {
    id: string;
    email: string;
    username: string;
    firstName: string;
    lastName: string;
    weight: number;
    height: number;
    activeDays: number;
    birthDate: string;
    technicalPoints: string | null;
    gear?: string[];
    /** Icons picked for gear items, by name; items without one get an icon guessed from the name. */
    gearIcons?: Record<string, string>;
    /** Whether other users can see you on the monthly leaderboard. */
    showOnLeaderboard: boolean;
    /** Only used for resting-energy estimates. */
    sex?: Sex | null;
}

export type Sex = "Male" | "Female";

// ── Personal access tokens ────────────────────────────────────────────────────

export type AccessTokenScope = "ingest:write" | "read" | "write";

/** A token as listed; the secret is never sent again after it was made. */
export interface AccessTokenData {
    id: string;
    name: string;
    scopes: AccessTokenScope[];
    createdAt: string;
    expiresAt: string | null;
    lastUsedAt: string | null;
    expired: boolean;
}

export interface CreateAccessTokenBody {
    name: string;
    scopes: AccessTokenScope[];
    /** Leave out (or null) for a token that never expires. */
    expiresInDays?: number | null;
}

export interface CreateAccessTokenResponse {
    token: AccessTokenData;
    /** The token itself, shown once. */
    secret: string;
}

// ── Health data ───────────────────────────────────────────────────────────────

/** One day of movement from the preferred source. */
export interface DailyActivityData {
    /** yyyy-MM-dd */
    date: string;
    source: string;
    steps: number | null;
    activeKcal: number | null;
    distanceM: number | null;
    floors: number | null;
    activeMinutes: number | null;
}

/** One sleep; `date` is the local date of waking up. */
export interface SleepSessionData {
    date: string;
    source: string;
    startUtc: string;
    endUtc: string;
    utcOffsetMinutes: number;
    asleepMin: number;
    awakeMin: number | null;
    lightMin: number | null;
    deepMin: number | null;
    remMin: number | null;
    efficiencyPct: number | null;
    score: number | null;
}

export interface HeartMetricsData {
    date: string;
    source: string;
    restingHr: number | null;
    hrvRmssdMs: number | null;
    spO2Pct: number | null;
    respiratoryRate: number | null;
    skinTempDeltaC: number | null;
}

export interface GetHealthDataOutput {
    activity: DailyActivityData[];
    sleep: SleepSessionData[];
    heart: HeartMetricsData[];
}

export interface MuscleGroupSets { muscleGroup: string; sets: number }
export interface CardioSummary { sessions: number; distanceKm: number; durationMinutes: number }
export interface HealthSummary {
    avgSleepMinutes: number | null;
    avgRestingHr: number | null;
    avgSteps: number | null;
    weightKg: number | null;
    weightChangeKg: number | null;
}

/** One period's numbers; in `average` the counts are means, so they can have decimals. */
export interface PeriodMetrics {
    sessions: number;
    activeDays: number;
    sets: number;
    volumeKg: number;
    setsByMuscleGroup: MuscleGroupSets[];
    cardio: CardioSummary;
    health: HealthSummary;
}

export interface PeriodPr {
    exerciseId: string;
    exerciseName: string;
    weightKg: number;
    previousBestKg: number;
    date: string;
}

export interface GoalProgress {
    weeklyActiveDays: number;
    periodTarget: number;
    activeDays: number;
    reached: boolean;
}

/** `average` is based on `averagePeriods` (0-4) periods; 0 means there is no history to compare with. */
export interface GetPeriodSummaryOutput {
    from: string;
    to: string;
    days: number;
    current: PeriodMetrics;
    previous: PeriodMetrics;
    average: PeriodMetrics;
    averagePeriods: number;
    prs: PeriodPr[];
    goal: GoalProgress | null;
}

export interface YearTopExercise {
    exerciseId: string;
    name: string;
    sessions: number;
    sets: number;
}

export interface YearStreak {
    days: number;
    from: string | null;
    to: string | null;
}

export interface YearBestMonth {
    /** 1 to 12. */
    month: number;
    sessions: number;
    volumeKg: number;
}

export interface YearActiveDay {
    date: string;
    sessions: number;
}

export interface YearGoalWeeks {
    weeklyActiveDays: number;
    weeks: number;
    weeksReached: number;
}

/** The year's totals plus what only a year has. `previous` is the span of equal length before it; `sessionsByMonth` has twelve numbers. */
export interface GetYearInReviewOutput {
    year: number;
    current: PeriodMetrics;
    previous: PeriodMetrics;
    trainingMinutes: number;
    topExercises: YearTopExercise[];
    prs: PeriodPr[];
    longestStreak: YearStreak;
    bestMonth: YearBestMonth | null;
    sessionsByMonth: number[];
    activeDays: YearActiveDay[];
    goal: GoalProgress | null;
    goalWeeks: YearGoalWeeks | null;
}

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
}
export type GoogleHealthSyncResult = SyncGoogleHealthResponse;

// ── Email ─────────────────────────────────────────────────────────────────────

export interface SendTestEmailResponse {
    /** The address the test email went to. */
    recipient: string;
}

// ── Body log ──────────────────────────────────────────────────────────────────

export interface BodyEntry {
    /** yyyy-MM-dd */
    date: string;
    weightKg: number;
    bodyFatPct: number | null;
    source: "Manual" | "Import" | "Signup";
}

export interface LogBodyBody {
    weightKg: number;
    /** A new reading; leave out to keep the day's existing one. */
    bodyFatPct?: number | null;
    clearBodyFat?: boolean;
}

// ── Food log ──────────────────────────────────────────────────────────────────

export type FoodDayStatus = "Complete" | "Incomplete";

export interface NutrientsData {
    kcal: number;
    proteinG: number;
    carbsG: number;
    fatG: number;
    fibreG?: number | null;
}

export interface ServingSizeData {
    name: string;
    grams: number;
}

export interface FoodData {
    id: string;
    name: string;
    brand: string | null;
    per100G: NutrientsData;
    servings: ServingSizeData[];
    source: "Manual" | "OpenFoodFacts" | "Import" | "Recipe";
    externalId: string | null;
    /** Set when the food is a recipe; its per100G is worked out from these. */
    recipe?: RecipeData | null;
}

export interface RecipeIngredientData {
    foodId: string;
    name: string;
    grams: number;
}

export interface RecipeData {
    ingredients: RecipeIngredientData[];
    /** The weight once made; null = the ingredients' weight together. */
    cookedGrams: number | null;
    /** How many servings it makes; adds a "serving" portion. */
    servings: number | null;
    /** The weight the values per 100 g are spread over. */
    totalGrams: number;
}

export interface RecipeIngredientInput {
    foodId: string;
    grams: number;
}

export interface RecipeBody {
    name: string;
    ingredients: RecipeIngredientInput[];
    cookedGrams?: number | null;
    servings?: number | null;
}

/** One thing in a saved meal: a food and amount, or a quick add (no foodId). */
export interface MealItemData {
    foodId: string | null;
    name: string;
    brand: string | null;
    grams: number | null;
    servingName: string | null;
    servingCount: number | null;
    nutrients: NutrientsData;
}

export interface SavedMealData {
    id: string;
    name: string;
    items: MealItemData[];
    totals: NutrientsData;
}

export interface ListSavedMealsOutput {
    meals: SavedMealData[];
}

export interface CreateSavedMealBody {
    name: string;
    /** yyyy-MM-dd */
    date: string;
    /** The entries to save; leave it out to save the whole day. */
    entryIds?: string[] | null;
}

export interface LogSavedMealBody {
    savedMealId: string;
    clientId?: string | null;
}

export interface LogSavedMealOutput {
    entries: FoodEntryData[];
    day: FoodDayData;
}

/** A food logged lately, with the amount logged last time. */
export interface RecentFoodData {
    food: FoodData;
    grams: number;
    servingName: string | null;
    servingCount: number | null;
    timesLogged: number;
}

export interface GetRecentFoodsOutput {
    foods: RecentFoodData[];
}

/** One week (Monday to Sunday) of the expenditure chart. */
export interface ExpenditureWeekData {
    /** yyyy-MM-dd, a Monday */
    weekStart: string;
    /** Average of the week's complete food days; null without any. */
    intakeKcal: number | null;
    completeDays: number;
    /** Average daily estimate; null before anything was logged. */
    expenditureKcal: number | null;
    /** The weight trend at the week's last weigh-in (or the latest before it). */
    trendKg: number | null;
}

/** What Bloom thinks you burn a day (#110). */
export interface ExpenditureData {
    kcal: number;
    /** How sure: Formula (not enough data yet), Low, Medium or High. */
    quality: string;
    /** Why it isn't using your data (yet), e.g. "needs a week of logging"; null once it is. */
    reason: string | null;
    /** Resting energy × activity, what it starts from. */
    formulaKcal: number;
    weeks: ExpenditureWeekData[];
}

export interface GetExpenditureOutput {
    /** Null when Nutrition or Expenditure estimate is switched off. */
    expenditure: ExpenditureData | null;
}

export interface CopyFoodEntriesBody {
    /** yyyy-MM-dd */
    fromDate: string;
    /** Only these entries; leave it out to copy the whole day. */
    entryIds?: string[] | null;
    clientId?: string | null;
}

export interface CopyFoodEntriesOutput {
    entries: FoodEntryData[];
    day: FoodDayData;
}

export interface FoodEntryData {
    id: string;
    clientId: string | null;
    name: string;
    brand: string | null;
    /** The food it was logged from; null for a quick add. */
    foodId: string | null;
    grams: number | null;
    servingName: string | null;
    servingCount: number | null;
    nutrients: NutrientsData;
    /** The food's values when it was logged; null for a quick add. */
    per100G: NutrientsData | null;
}

export interface FoodDayData {
    /** yyyy-MM-dd */
    date: string;
    status: FoodDayStatus;
    entries: FoodEntryData[];
    totals: NutrientsData;
}

export interface NutritionTargetsData {
    kcal: number;
    proteinG: number;
    carbsG: number;
    fatG: number;
}

export interface GetNutritionTargetsOutput {
    targets: NutritionTargetsData | null;
}

export interface LogFoodEntryOutput {
    entry: FoodEntryData;
    day: FoodDayData;
}

export interface UpdateFoodEntryOutput {
    entry: FoodEntryData;
    day: FoodDayData;
}

/** Per 100 g of a product from the food database; any value can be missing. */
export interface ProductNutrientsData {
    kcal: number | null;
    proteinG: number | null;
    carbsG: number | null;
    fatG: number | null;
    fibreG: number | null;
}

/** A product from Open Food Facts, not yet in the user's foods. */
export interface ProductData {
    barcode: string;
    name: string;
    brand: string | null;
    per100G: ProductNutrientsData;
    servings: ServingSizeData[];
    /** Calories and macros are all there and plausible; otherwise ask the user to fill them in before saving. */
    complete: boolean;
}

export interface SearchFoodsOutput {
    /** Own foods first, including saved copies of the products found. */
    foods: FoodData[];
    products: ProductData[];
    /** The food database couldn't be reached; own foods are still complete. */
    onlineUnavailable: boolean;
}

export interface SaveDatabaseFoodOutput {
    food: FoodData;
    /** False when the product was saved before and that copy came back. */
    created: boolean;
}

/** A product from the food database, saved by barcode, with the values the user checked or filled in. */
export interface DatabaseFoodBody {
    barcode: string;
    name: string;
    brand: string | null;
    per100G: NutrientsData;
    servings?: ServingSizeData[] | null;
}

export interface FoodBody {
    name: string;
    brand: string | null;
    per100G: NutrientsData;
    servings?: ServingSizeData[] | null;
}

/** A food and an amount (foodId + grams), or a quick add (nutrients, optionally name). */
export interface LogFoodEntryBody {
    clientId?: string | null;
    foodId?: string | null;
    grams?: number | null;
    servingName?: string | null;
    servingCount?: number | null;
    name?: string | null;
    nutrients?: NutrientsData | null;
}

export interface UpdateFoodEntryBody {
    grams?: number | null;
    servingName?: string | null;
    servingCount?: number | null;
    name?: string | null;
    nutrients?: NutrientsData | null;
}

export interface SetFoodDayStatusBody {
    status: FoodDayStatus;
}

export interface SetNutritionTargetsBody {
    kcal: number;
    proteinG: number;
    carbsG: number;
    fatG: number;
}

export interface RegisterUserBody {
    email: string;
    username: string;
    password: string;
    firstName: string;
    lastName: string;
    weight: number;
    height: number;
    activeDays: number;
    birthDate: string;
}

export interface RegisterUserResponse {
    token: string;
}

export interface LoginUserBody {
    email: string;
    password: string;
}

export interface LoginUserResponse {
    token: string;
}

export interface UpdateUserInfoBody {
    email: string;
    username: string;
    firstName: string;
    lastName: string;
    weight: number;
    height: number;
    activeDays: number;
    birthDate: string;
}

export interface UpdateUserInfoResponse {
    userId: string;
}

export interface ChangeUserPasswordBody {
    oldPassword: string;
    newPassword: string;
}

export interface UpdateTechnicalPointsBody {
    technicalPoints: string | null;
}

// ── Preferences ───────────────────────────────────────────────────────────────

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
    };
    prompts: { sessionRpe: PromptFrequency; readinessCheckIn: PromptFrequency };
    loggingAids: { quickLog: boolean; voiceLogging: boolean; recentFoodsFirst: boolean };
    notifications: { weeklyRecapEmail: boolean; monthlyRecapEmail: boolean; yearInReviewEmail: boolean; goalReached: boolean; connectionProblems: boolean };
    privacy: { hideSensitiveNumbers: boolean; showOnLeaderboard: boolean };
}

type PatchOf<T> = { [G in keyof T]?: { [K in keyof T[G]]?: T[G][K] | null } | null };

/** PATCH /users/me/preferences: only the settings to change. */
export type UpdatePreferencesBody = PatchOf<PreferencesResponse>;
