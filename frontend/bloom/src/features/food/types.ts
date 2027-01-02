export type FoodDayStatus = "Complete" | "Incomplete";

export interface NutrientsData {
    kcal: number;
    proteinG: number;
    carbsG: number;
    fatG: number;
    fibreG?: number | null;
    /** Every other known nutrient by catalog key (`getNutrients`), in its unit; missing = unknown, not zero. */
    other?: Record<string, number> | null;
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
    /** "QuickAdd": a quick add you repeat, offered like a food; it has no id on the server and is logged as a quick add again. */
    source: "Manual" | "OpenFoodFacts" | "Import" | "Recipe" | "Generic" | "QuickAdd";
    externalId: string | null;
    /** Set when the food is a recipe; its per100G is worked out from these. */
    recipe?: RecipeData | null;
    /** The picture chosen for it (an emoji); null = guessed from the name. */
    icon?: string | null;
    createdAt?: string | null;
    updatedAt?: string | null;
    /** Its barcodes as printed (EAN-13, EAN-8, …): a scan finds this food first. */
    barcodes?: string[] | null;
}

export interface RecipeIngredientData {
    foodId: string;
    name: string;
    grams: number;
    /** The ingredient's values when the recipe was last saved or logged. */
    per100G: NutrientsData;
    servingName?: string | null;
    servingCount?: number | null;
}

export interface RecipeData {
    ingredients: RecipeIngredientData[];
    /** The weight once made; null = the ingredients' weight together. */
    cookedGrams: number | null;
    /** How many servings it makes; adds a "serving" portion. */
    servings: number | null;
    /** The weight the values per 100 g are spread over. */
    totalGrams: number;
    description: string | null;
    steps: string[];
}

export interface RecipeIngredientInput {
    foodId: string;
    grams: number;
    /** The portion the amount was entered in. */
    servingName?: string | null;
    servingCount?: number | null;
}

export interface RecipeBody {
    name: string;
    ingredients: RecipeIngredientInput[];
    cookedGrams?: number | null;
    servings?: number | null;
    description?: string | null;
    steps?: string[] | null;
    /** The recipe's picture (an icon name). */
    icon?: string | null;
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
    /** The picture picked for it; null shows one from its name. */
    icon?: string | null;
    description?: string | null;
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
    /** Save these amounts of your foods instead of logged entries. */
    foods?: SavedMealFood[] | null;
    /** The meal's picture (an icon name). */
    icon?: string | null;
    description?: string | null;
}

/** One line of an edited meal: an amount of a food, or `keep`: the place of an item to leave as it was. */
export interface SavedMealLine {
    foodId?: string | null;
    grams?: number | null;
    servingName?: string | null;
    servingCount?: number | null;
    keep?: number | null;
}

export interface UpdateSavedMealBody {
    name: string;
    items: SavedMealLine[];
    icon?: string | null;
    description?: string | null;
}

export interface LogSavedMealBody {
    savedMealId: string;
    clientId?: string | null;
    /** When it was eaten (ISO 8601); now when left out. */
    loggedAt?: string | null;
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
    /** How often it was logged around the time asked for (0 without one). */
    timesAround: number;
}

/** A meal still to come today and what it can hold of what is left (#179). */
export interface MealLeftData {
    /** When it usually happens today, with the client's offset; for what is left after the usual meals, now. */
    time: string;
    share: number;
    snack: boolean;
    kcal: number;
    proteinG: number;
    carbsG: number;
    fatG: number;
}

export interface NextMealData {
    left: NutrientsData;
    /** In time order: the first is the next one. Empty when nothing is left. */
    meals: MealLeftData[];
    /** The meals come from your waking hours (or the setting), not from your log yet. */
    isDefault: boolean;
}

export interface GetNextMealOutput {
    plan: NextMealData | null;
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
    /** Average of MacroFactor's imported daily estimates; null without any. */
    importedKcal?: number | null;
}

/** What Bloom thinks you burn a day (#110). */
export interface ExpenditureData {
    /** Null while `missing` keeps it from being worked out. */
    kcal: number | null;
    /** How sure: Formula or Imported (not enough data yet: the formula, or where MacroFactor left off), Low, Medium or High. */
    quality: string;
    /** Why it isn't using your data (yet), e.g. "needs a week of logging"; null once it is. */
    reason: string | null;
    /** Resting energy × activity, what it starts from without an imported estimate. */
    formulaKcal: number | null;
    weeks: ExpenditureWeekData[];
    /** What the formula still needs from you: "weight", "height" and "birthDate". */
    missing: string[];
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
    /** From an import (a MacroFactor export): a quick add whose amount is only shown. */
    imported?: boolean;
    /** Who pushed it through the ingest API, and the amount as they worded it; null otherwise. */
    source?: string | null;
    amount?: string | null;
    /** Drinking water: its grams are millilitres that count toward the day's water; shown as an amount only. */
    isWater?: boolean;
    /** When it was eaten (ISO 8601, UTC): its place on the day's timeline. */
    loggedAt: string;
}

export interface FoodDayData {
    /** yyyy-MM-dd */
    date: string;
    status: FoodDayStatus;
    entries: FoodEntryData[];
    totals: NutrientsData;
    /** Per nutrient (fibre and `other`), the share of the day's calories from foods that know it, 0–1; missing = none do. */
    coverage?: Record<string, number> | null;
}

/** One day of the week strip: its totals against the targets that applied (null when none did). */
/** One day of the export: entries, totals, the targets that applied and the expenditure estimate. */
export interface FoodExportDayData {
    date: string;
    status: string;
    entries: FoodEntryData[];
    totals: NutrientsData;
    targets: NutritionTargetsData | null;
    expenditureKcal: number | null;
}

export interface ExportFoodLogOutput {
    expenditure: boolean;
    days: FoodExportDayData[];
}

export interface FoodDaySummaryData {
    /** yyyy-MM-dd */
    date: string;
    status: FoodDayStatus;
    entries: number;
    totals: NutrientsData;
    targets: NutritionTargetsData | null;
}

export interface StepAdjustmentData {
    kcal: number;
    extraSteps: number;
    needsData: boolean;
}

export interface ParsedItemData {
    food: FoodData | null;
    name: string;
    grams: number | null;
    servingName: string | null;
    servingCount: number | null;
    nutrients?: NutrientsData | null;
}

/** A generic food not saved to your foods yet, with the amount written worked out for its portions. */
export interface ParsedGenericData {
    food: ProductData;
    grams: number;
    servingName: string | null;
    servingCount: number | null;
}

export interface ParsedPartData {
    text: string;
    name: string;
    match: string | null;
    items: ParsedItemData[];
    /** For a part none of your own foods match: the best generic foods, the first goes on the plate. */
    generic: ParsedGenericData[];
    /** When one of your own foods matched: the others of yours that fit the words, closest first, to swap to. */
    others: FoodData[];
}

export interface ParseMealTextOutput {
    parts: ParsedPartData[];
}

export interface ParseMealTextBody {
    text: string;
    today: string;
    at?: string | null;
}

export interface ShoppingItemData {
    /** The same for the same food every time. */
    key: string;
    name: string;
    brand: string | null;
    icon: string | null;
    /** Everything planned of it; null when it was planned without an amount. */
    grams: number | null;
    /** The portion it was planned in, when that was the same one every time. */
    servingName: string | null;
    servingCount: number | null;
    /** The last day it's planned on (yyyy-MM-dd). */
    until: string;
}

export interface GetShoppingListOutput {
    items: ShoppingItemData[];
}

export interface GetWeeklyProteinOutput {
    gramsPerKg: number | null;
}

export interface NutritionTargetsData {
    /** The first day these targets apply to (yyyy-MM-dd). */
    from: string;
    kcal: number;
    proteinG: number;
    carbsG: number;
    fatG: number;
    /** "Training" or "Rest" when the goal gives training days more (#130); null when every day is the same. */
    dayKind?: "Training" | "Rest" | null;
    /** The weekly average behind a training or rest day: what the targets are set to. */
    average?: EditedTargetsBody | null;
}

export interface GetNutritionTargetsOutput {
    targets: NutritionTargetsData | null;
    steps?: StepAdjustmentData | null;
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
    /** Every other nutrient the database gives, by catalog key; sent back in `per100G.other` when saving. */
    other?: Record<string, number> | null;
}

/** Where a food from a database comes from: a branded product, or a curated whole food (USDA). */
export type ProductSource = "OpenFoodFacts" | "Generic";

/** A product from Open Food Facts or a generic food (USDA), not yet in the user's foods. */
export interface ProductData {
    /** A barcode for Open Food Facts, the dataset's code ("usda:173944") for a generic food. */
    externalId: string;
    source: ProductSource;
    /** For generic foods, the dataset ("USDA"). */
    dataset: string | null;
    name: string;
    brand: string | null;
    per100G: ProductNutrientsData;
    /** The serving and the common portions ("1 medium (7\" to 7-7/8\" long)" = 118 g). */
    servings: ServingSizeData[];
    /** Calories and macros are all there and plausible; otherwise ask the user to fill them in before saving. */
    complete: boolean;
}

export interface SearchFoodsOutput {
    /** Own foods first, including saved copies of the products found. */
    foods: FoodData[];
    products: ProductData[];
    /** Open Food Facts couldn't be reached; own foods and generic foods are still complete. */
    onlineUnavailable: boolean;
}

export interface SaveDatabaseFoodOutput {
    food: FoodData;
    /** False when the product was saved before and that copy came back. */
    created: boolean;
}

/** A food from a database, saved by its id there, with the values the user checked or filled in. */
export interface DatabaseFoodBody {
    externalId: string;
    /** Defaults to OpenFoodFacts. */
    source?: ProductSource | null;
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
    icon?: string | null;
    /** Codes that find this food when scanned. Left out on an update, they stay as they are. */
    barcodes?: string[] | null;
    /** A barcode already on another of your foods is refused (409) unless this moves it here. */
    moveBarcodes?: boolean;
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
    /** When it was eaten (ISO 8601); now when left out. */
    loggedAt?: string | null;
}

/** A whole plate in one request (POST food/days/{date}/entries/batch): every item or none. */
export interface LogFoodEntriesBody {
    items: Omit<LogFoodEntryBody, "clientId" | "loggedAt">[];
    /** The items get ids derived from it ({@link itemClientId} in outbox.ts). */
    clientId?: string | null;
    loggedAt?: string | null;
}

/** Leave out the amount and send only `loggedAt` to move an entry to another time. */
export interface UpdateFoodEntryBody {
    grams?: number | null;
    servingName?: string | null;
    servingCount?: number | null;
    name?: string | null;
    nutrients?: NutrientsData | null;
    loggedAt?: string | null;
}

export interface SetFoodDayStatusBody {
    status: FoodDayStatus;
}

export interface SetNutritionTargetsBody {
    kcal: number;
    proteinG: number;
    carbsG: number;
    fatG: number;
    /** The client's date: the targets apply from this day on. */
    from?: string | null;
}

// ── Weekly check-in (#111) ────────────────────────────────────────────────────

export type WeightGoal = "Lose" | "Maintain" | "Gain";
export type MacroSplit = "Balanced" | "LowFat" | "LowCarb";
export type Weekday = "Monday" | "Tuesday" | "Wednesday" | "Thursday" | "Friday" | "Saturday" | "Sunday";
export type CheckInStatus = "Pending" | "Accepted" | "Skipped";

export interface NutritionGoalData {
    goal: WeightGoal;
    /** % of body weight per week, always positive; 0 when maintaining. */
    ratePct: number;
    proteinPerKg: number;
    split: MacroSplit;
    checkInDay: Weekday;
    /** % more calories on training days than the average (#130); 0 = the same every day. */
    trainingShiftPct?: number;
    /** The weight to reach (#193); null = none. The check-in suggests maintenance once the trend gets there. */
    targetWeightKg?: number | null;
}

export interface CheckInData {
    id: string;
    weekStart: string;
    expenditureKcal: number;
    previousKcal: number | null;
    kcal: number;
    proteinG: number;
    carbsG: number;
    fatG: number;
    /** The goal would have gone under the safe minimum, so the minimum is suggested. */
    floorApplied: boolean;
    /** The change was held to 150 kcal this week. */
    limited: boolean;
    status: CheckInStatus;
}

export interface GetWeeklyCheckInOutput {
    /** False when Nutrition or Weekly check-in is off; the rest is then null. */
    enabled: boolean;
    goal: NutritionGoalData | null;
    checkIn: CheckInData | null;
}

export interface SetNutritionGoalBody extends NutritionGoalData {
    /** The client's date: a changed training-day shift applies from this day on. */
    from?: string;
}

export interface EditedTargetsBody {
    kcal: number;
    proteinG: number;
    carbsG: number;
    fatG: number;
}

export interface AcceptCheckInBody {
    from: string;
    edited?: EditedTargetsBody | null;
}

// ── MacroFactor import (#68) ──────────────────────────────────────────────────

/** One food from the export: totals for the amount eaten, and when (UTC). */
export interface ImportFoodBody {
    name: string;
    loggedAt: string;
    kcal: number;
    proteinG: number;
    carbsG: number;
    fatG: number;
    fibreG: number | null;
    grams: number | null;
    servingName: string | null;
    servingCount: number | null;
}

export interface ImportFoodDayBody { date: string; entries: ImportFoodBody[] }
export interface ImportWeightBody { date: string; weightKg: number }
export interface ImportExpenditureBody { date: string; kcal: number }

export interface ImportMacroFactorBody {
    fileName: string;
    food: ImportFoodDayBody[];
    weights: ImportWeightBody[];
    expenditure: ImportExpenditureBody[];
}

/** `skipped`: days left as they were (logged in Bloom, or a weigh-in that isn't MacroFactor's). */
export interface ImportCounts { added: number; updated: number; skipped: number }

export interface ImportDayFailure { date: string; kind: "food" | "weight" | "expenditure"; reason: string }

export interface ImportMacroFactorOutput {
    /** The import in the history, for undo (null when nothing changed). */
    batchId: string | null;
    foodDays: ImportCounts;
    foodEntries: number;
    weights: ImportCounts;
    expenditureDays: number;
    failures: ImportDayFailure[];
}

/** One nutrient Bloom logs (`GET /api/food/nutrients`), in display order. */
export interface NutrientData {
    key: string;
    name: string;
    unit: "kcal" | "g" | "mg" | "µg";
    group: "Energy" | "Carbs" | "Fat" | "Protein" | "Vitamins" | "Minerals" | "Other";
    parent: string | null;
    /** Energy, protein, carbs, fat, fibre: fields of their own, not in `other`. */
    core: boolean;
}

/** The average logged day of a range (`GET /api/food/nutrients/summary`). */
export interface NutrientSummaryData {
    from: string;
    to: string;
    /** Days with something logged: the average is over these. */
    loggedDays: number;
    average: NutrientsData;
    coverage: Record<string, number>;
}

export interface ListNutrientsOutput {
    nutrients: NutrientData[];
}

/** One nutrient's target on a day (`GET /api/food/nutrient-targets`). */
export interface NutrientTargetData {
    key: string;
    /** The goal: aim for at least this much; null = none. */
    min: number | null;
    /** The limit: stay under this; null = none. */
    max: number | null;
    /** Reference (EFSA first, US where EFSA has a gap), Custom (yours) or Off. */
    source: "Reference" | "Custom" | "Off";
    /** Where the numbers come from ("EFSA PRI, men; limit EFSA UL"), or "Your own". */
    basis: string | null;
    /** The reference values, also when yours replace them: the editor's starting point. */
    referenceMin: number | null;
    referenceMax: number | null;
}

export interface NutrientTargetsData {
    date: string;
    /** Energy and the macros aren't here: they're the calorie and macro targets. */
    nutrients: NutrientTargetData[];
    /** No sex in the profile: values that differ use the lower of men's and women's. */
    sexMissing: boolean;
    /** Your own targets are saved with the calorie targets, so they need those first. */
    hasCalorieTargets: boolean;
}

export interface GetNutrientTargetsOutput {
    /** Null when Nutrition or Nutrient targets is switched off. */
    targets: NutrientTargetsData | null;
}

export interface NutrientTargetBody { key: string; min?: number | null; max?: number | null; off?: boolean }

export interface SetNutrientTargetsBody {
    /** Every nutrient you set yourself; empty resets all to the reference values. */
    nutrients: NutrientTargetBody[];
    from?: string | null;
}

// ── Food recommendations (#180-#183) ──────────────────────────────────────────

export interface UsualMealItemData {
    food: FoodData;
    grams: number;
}

export interface UsualMealData {
    items: UsualMealItemData[];
    /** Its usual time, in minutes since local midnight. */
    minute: number;
    /** On how many different days. */
    days: number;
    aroundNow: boolean;
}

export interface GetUsualMealsOutput {
    meals: UsualMealData[];
    loggedDays: number;
}

export interface GoesWithData {
    food: FoodData;
    grams: number;
    /** The food on the plate it goes with: `times` of the `of` times you had that. */
    with: string;
    times: number;
    of: number;
}

export interface GetFoodsGoingWithOutput {
    foods: GoesWithData[];
}

/** A generic food of a meal idea, saved to your foods when you pick the idea. */
export interface MealIdeaFood {
    externalId: string;
    name: string;
    per100G: NutrientsData;
    grams: number;
}

export interface SuggestionItemData {
    food: FoodData | null;
    idea: MealIdeaFood | null;
    grams: number;
}

export interface MealSuggestionData {
    /** "usual", "saved", "recipe", "again" (had lately, not a habit yet) or "idea". */
    kind: string;
    title: string;
    reason: string;
    factor: number;
    totals: NutrientsData;
    items: SuggestionItemData[];
    /** The last day you had it (yyyy-MM-dd); null when you never did. */
    last?: string | null;
}

export interface SuggestNextMealOutput {
    budget: NutrientsData | null;
    suggestions: MealSuggestionData[];
}

export interface PlateOfferData {
    food: FoodData;
    grams: number;
    /** "protein", "carbs", "fat" or "kcal": what it adds most of what's missing. */
    macro: string;
    amount: number;
}

export interface CompletePlateOutput {
    offers: PlateOfferData[];
}

export interface SavedMealFood {
    foodId: string;
    grams: number;
    servingName?: string | null;
    servingCount?: number | null;
}

/** One day of the energy balance (#260). */
export interface EnergyDayData {
    date: string;
    /** Null for a day still to come. */
    burnKcal: number | null;
    /** What is logged, complete or not; null with nothing logged. */
    intakeKcal: number | null;
    /** Only on a day that counts: a complete food log, today not included. */
    balanceKcal: number | null;
    /** A workout without heart rate went into the burn. */
    estimated: boolean;
    inProgress: boolean;
}

/** One week (Monday to Sunday): totals over the counted days, and the average daily balance. */
export interface EnergyWeekData {
    weekStart: string;
    days: EnergyDayData[];
    countedDays: number;
    burnKcal: number | null;
    intakeKcal: number | null;
    balanceKcal: number | null;
    /** "Deficit", "Maintenance" or "Surplus"; null with too few counted days. */
    verdict: string | null;
    weeklyKg: number | null;
    /** The burns were shifted to match what food and weight say. */
    anchored: boolean;
}

export interface EnergyBalanceData {
    /** "weight", "height" or "birthDate": what resting energy can't be worked out without. */
    missing: string[];
    weeks: EnergyWeekData[];
}

export interface GetEnergyBalanceOutput {
    /** Null when Nutrition or Energy balance is switched off. */
    balance: EnergyBalanceData | null;
}

/** Water drunk on a day, in millilitres, and the daily goal. */
export interface WaterDayData {
    date: string;
    ml: number;
    goalMl: number;
}

/** More (+2) or fewer (-1) sessions of a kind a week than now (#304). */
export interface TrainingChange {
    /** Strength, Running, Walking, Hiking, Cycling, Swimming, Rowing, Elliptical or Other. */
    kind: string;
    sessionsPerWeek: number;
}

export interface ProjectWeightBody {
    /** yyyy-MM-dd */
    today: string;
    intakeKcal: number;
    weeks: number;
    training?: TrainingChange[] | null;
}

export interface ProjectedWeekData {
    week: number;
    ends: string;
    weightKg: number;
    lowKg: number;
    highKg: number;
    expenditureKcal: number;
}

export interface TrainingEffectData {
    kind: string;
    sessionsPerWeek: number;
    kcalPerSession: number;
    /** Sessions (your last sessions of the kind) or MetEstimate (none logged, so a standard estimate). */
    basis: string;
}

export interface WeightProjectionData {
    startWeightKg: number;
    expenditureKcal: number;
    /** Estimate (measured from your food and weight) or Formula. */
    expenditureSource: string;
    intakeKcal: number;
    /** Why the band is as wide as it is, in words. */
    rangeBasis: string;
    /** What the band rests on: Formula, Short (under two weeks of expenditure) or Measured. */
    rangeSource: string;
    /** Week 0 is where you are now. */
    weeks: ProjectedWeekData[];
    training: TrainingEffectData[];
}

export interface ProjectWeightOutput {
    /** Null when Nutrition is off. */
    projection: WeightProjectionData | null;
}
