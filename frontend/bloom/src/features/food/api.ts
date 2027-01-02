import { persistedPeek } from "../../utils/persistedPeek.ts";
import { currentLanguage } from "../../i18n/index.ts";
import { fetchFromServer, peek, remember } from "../../assets/js/data/apiClient.ts";
import type { AcceptCheckInBody, CheckInData, GetWeeklyCheckInOutput, NutritionGoalData, SetNutritionGoalBody, ExpenditureData, GetExpenditureOutput, EnergyBalanceData, GetEnergyBalanceOutput, CreateSavedMealBody, DatabaseFoodBody, FoodBody, FoodData, FoodDayData, FoodDayStatus, GetNutritionTargetsOutput, ParseMealTextBody, ParsedPartData, ParseMealTextOutput, GetNextMealOutput, GetRecentFoodsOutput, ListSavedMealsOutput, NutritionTargetsData, RecentFoodData, RecipeBody, SaveDatabaseFoodOutput, SavedMealData, SearchFoodsOutput, UpdateSavedMealBody, SetNutritionTargetsBody, UpdateFoodEntryBody, UpdateFoodEntryOutput } from "./types.ts";
import type { GetShoppingListOutput, NextMealData, ShoppingItemData } from "./types.ts";
import type { CompletePlateOutput, GetFoodsGoingWithOutput, GetUsualMealsOutput, GoesWithData, PlateOfferData, SuggestNextMealOutput } from "./types.ts";
import type { FoodDaySummaryData, ImportMacroFactorBody, ImportMacroFactorOutput, ListNutrientsOutput, NutrientData, NutrientSummaryData } from "./types.ts";
import type { ExportFoodLogOutput } from "./types.ts";
import type { GetNutrientTargetsOutput, NutrientTargetsData, SetNutrientTargetsBody } from "./types.ts";
import type { ProjectWeightBody, ProjectWeightOutput, WeightProjectionData } from "./types.ts";
import { offlineCache } from "../../offline/offlineCache.ts";
import { forgetBody } from "../body/api.ts";

export type { FoodData, FoodDayData, NutritionTargetsData };

let _nutrients: Promise<NutrientData[]> | null = null;

/** Every nutrient Bloom logs, in display order. The same for everyone and every visit: asked once. */
export function getNutrients(): Promise<NutrientData[]> {
    _nutrients ??= offlineCache.withFallback("food:nutrients", () => fetchFromServer<ListNutrientsOutput>("food/nutrients", "GET"))
        .then(r => r.nutrients)
        .catch(e => { _nutrients = null; throw e; });
    return _nutrients;
}

/** Every nutrient on an average logged day from `from` to `to` (yyyy-MM-dd, both included). */
export function getNutrientSummary(from: string, to: string): Promise<NutrientSummaryData> {
    return fetchFromServer<NutrientSummaryData>(`food/nutrients/summary?from=${from}&to=${to}`, "GET");
}

const _nutrientTargets = new Map<string, Promise<NutrientTargetsData | null>>();

/**
 * Every nutrient's goal and limit on a day (yyyy-MM-dd): yours, else the reference values. Null when nutrient targets are
 * switched off. Remembered per day for the visit.
 */
export function getNutrientTargets(date: string): Promise<NutrientTargetsData | null> {
    let found = _nutrientTargets.get(date);
    if (!found) {
        found = remember(fetchFromServer<GetNutrientTargetsOutput>(`food/nutrient-targets?date=${date}`, "GET")
            .then(o => o.targets)
            .catch(e => { _nutrientTargets.delete(date); throw e; }));
        _nutrientTargets.set(date, found);
    }
    return found;
}

/** Your own nutrient targets from a day on; an empty list resets to the reference values. */
export async function setNutrientTargets(body: SetNutrientTargetsBody): Promise<NutrientTargetsData> {
    const targets = await fetchFromServer<NutrientTargetsData>("food/nutrient-targets", "PUT", body);
    _nutrientTargets.clear();
    return targets;
}

const foodStore = persistedPeek<FoodData[]>("foods");
let _foods: Promise<FoodData[]> | null = null;

/** Your foods, by name. Cached for the visit and on the device, so search works offline. */
export function getFoods(): Promise<FoodData[]> {
    _foods ??= remember(foodStore.track(offlineCache.withFallback("food:foods", () => fetchFromServer<FoodData[]>("food/foods", "GET")))
        .catch(e => { _foods = null; throw e; }));
    return _foods;
}

/** Foods already loaded, or the last visit's answer, so the add-food dialog opens with its list. */
export function peekFoods(): FoodData[] | undefined {
    return peek(_foods) ?? foodStore.read();
}

export async function createFood(body: FoodBody): Promise<FoodData> {
    const food = await fetchFromServer<FoodData>("food/foods", "POST", body);
    _foods = null;
    return food;
}

/** The app's language, so the server reads a word the way the person means it ("paprika" is a bell pepper in Dutch, a spice in English; #265). */
const languageHeader = (): Record<string, string> => ({ "Accept-Language": currentLanguage() });

/** Your foods, generic foods (USDA) and Open Food Facts products for a name, brand or barcode. Needs the server (and Open Food Facts the internet). */
export function searchFoods(query: string, { local = false } = {}): Promise<SearchFoodsOutput> {
    return fetchFromServer<SearchFoodsOutput>(`food/search?q=${encodeURIComponent(query)}${local ? "&local=true" : ""}`, "GET", undefined, { headers: languageHeader() });
}

/** Saves a product or generic food to your foods; one saved before returns that copy. */
export async function saveDatabaseFood(body: DatabaseFoodBody): Promise<FoodData> {
    const { food } = await fetchFromServer<SaveDatabaseFoodOutput>("food/foods/from-database", "POST", body);
    _foods = null;
    return food;
}

export async function updateFood(id: string, body: FoodBody): Promise<FoodData> {
    const food = await fetchFromServer<FoodData>(`food/foods/${id}`, "PUT", body);
    _foods = null;
    return food;
}

export async function deleteFood(id: string): Promise<void> {
    await fetchFromServer<void>(`food/foods/${id}`, "DELETE");
    _foods = null;
}

/** A day's log. Remembered on the device per date, so a day seen before opens offline. */
export function getFoodDay(date: string): Promise<FoodDayData> {
    return offlineCache.withFallback(`food:day:${date}`, () => fetchFromServer<FoodDayData>(`food/days/${date}`, "GET"));
}

/** Totals against each day's targets for `days` days from `from` (the week strip). Remembered on the device. */
export function getFoodDays(from: string, days = 7): Promise<FoodDaySummaryData[]> {
    return offlineCache.withFallback(`food:days:${from}:${days}`,
        () => fetchFromServer<FoodDaySummaryData[]>(`food/days?from=${from}&days=${days}`, "GET"));
}

/** Always from the server: a stale export would silently miss days. */
export function exportFoodLog(from: string, to: string): Promise<ExportFoodLogOutput> {
    return fetchFromServer<ExportFoodLogOutput>(`food/export?from=${from}&to=${to}`, "GET");
}

export function updateFoodEntry(date: string, entryId: string, body: UpdateFoodEntryBody): Promise<UpdateFoodEntryOutput> {
    return fetchFromServer<UpdateFoodEntryOutput>(`food/days/${date}/entries/${entryId}`, "PUT", body);
}

export function deleteFoodEntry(date: string, entryId: string): Promise<FoodDayData> {
    return fetchFromServer<FoodDayData>(`food/days/${date}/entries/${entryId}`, "DELETE");
}

export function setFoodDayStatus(date: string, status: FoodDayStatus): Promise<FoodDayData> {
    return fetchFromServer<FoodDayData>(`food/days/${date}/status`, "PUT", { status });
}

/**
 * The targets that applied on a day (yyyy-MM-dd), or null when none were set by then. Targets have a history (#111):
 * accepting a check-in changes today and later, earlier days keep theirs. Always asked again, because logging a workout
 * turns a rest day into a training day (#130); the last answer per day is kept on the device for offline.
 */
export async function getTargets(date: string): Promise<GetNutritionTargetsOutput> {
    const out = await offlineCache.withFallback(`food:targets:${date}`,
        () => fetchFromServer<GetNutritionTargetsOutput>(`food/targets?date=${date}`, "GET"));
    return out;
}

/** Protein a day per kg over the past week; null without data or with insights off. */
/** What a typed description of a meal matches; nothing is logged (#135). */
export async function parseMealText(body: ParseMealTextBody): Promise<ParsedPartData[]> {
    return (await fetchFromServer<ParseMealTextOutput>("food/parse", "POST", body, { headers: languageHeader() })).parts;
}

/** Sets the targets from a day on. */
export async function setTargets(body: SetNutritionTargetsBody): Promise<NutritionTargetsData> {
    const targets = await fetchFromServer<NutritionTargetsData>("food/targets", "PUT", body);
    _nutrientTargets.clear();
    return targets;
}

// ── Weekly check-in (#111) ────────────────────────────────────────────────────

/** Your goal and the check-in waiting for an answer; `enabled` is false when the check-in is switched off. */
export function getWeeklyCheckIn(): Promise<GetWeeklyCheckInOutput> {
    return fetchFromServer<GetWeeklyCheckInOutput>("food/check-in", "GET");
}

export function setGoal(body: SetNutritionGoalBody): Promise<NutritionGoalData> {
    return fetchFromServer<NutritionGoalData>("food/goal", "PUT", body);
}

/** Works out this week's check-in now instead of waiting for the weekday. */
export function checkInNow(today: string): Promise<CheckInData> {
    return fetchFromServer<CheckInData>(`food/check-in?today=${today}`, "POST");
}

/** Takes the suggestion (or your edit) as your targets from `from` on. */
export async function acceptCheckIn(id: string, body: AcceptCheckInBody): Promise<NutritionTargetsData> {
    const targets = await fetchFromServer<NutritionTargetsData>(`food/check-ins/${id}/accept`, "POST", body);
    _nutrientTargets.clear();
    return targets;
}

export function skipCheckIn(id: string): Promise<CheckInData> {
    return fetchFromServer<CheckInData>(`food/check-ins/${id}/skip`, "POST");
}

// ── Faster logging (#109) ─────────────────────────────────────────────────────

/**
 * Foods logged lately, most often first, with last time's amount. With `at`, the ones you usually eat around that
 * time of day come first (the add sheet's picks for an hour). Remembered on the device for offline use.
 */
export async function getRecentFoods(today: string, at?: Date): Promise<RecentFoodData[]> {
    const query = at ? `&at=${encodeURIComponent(at.toISOString())}` : "";
    const out = await offlineCache.withFallback(at ? `food:recent:${at.getHours()}` : "food:recent",
        () => fetchFromServer<GetRecentFoodsOutput>(`food/recent?today=${today}${query}`, "GET"));
    return out.foods;
}

/**
 * The meals probably left today and what each can hold of what is left (#179), as of `now`. Null when Food suggestions or
 * Nutrition is off, or no targets are set. Not remembered: it only means something right now.
 */
export async function getNextMeal(date: string, now: Date): Promise<NextMealData | null> {
    const out = await fetchFromServer<GetNextMealOutput>(`food/next-meal?date=${date}&at=${encodeURIComponent(localIso(now))}`, "GET");
    return out.plan;
}

/** Meals you keep repeating, those around `at` first (#180). */
export function getUsualMeals(at: Date): Promise<GetUsualMealsOutput> {
    return fetchFromServer<GetUsualMealsOutput>(`food/usual-meals?at=${encodeURIComponent(localIso(at))}`, "GET");
}

/** What you usually eat along with these foods (#180). */
export async function getGoesWith(foodIds: string[], today: string): Promise<GoesWithData[]> {
    const foods = foodIds.map(id => `foods=${id}`).join("&");
    return (await fetchFromServer<GetFoodsGoingWithOutput>(`food/goes-with?today=${today}&${foods}`, "GET")).foods;
}

/** Meals scaled to what the next meal can hold (#181, #183). */
export function getSuggestions(date: string, at: Date): Promise<SuggestNextMealOutput> {
    return fetchFromServer<SuggestNextMealOutput>(`food/next-meal/suggestions?date=${date}&at=${encodeURIComponent(localIso(at))}`, "GET");
}

/** What the add-food sheet offers before you type: the foods and meals you usually have around this hour. */
export interface Picks {
    date: string;
    hour: number;
    recent: RecentFoodData[];
    usual: GetUsualMealsOutput | null;
    suggestions: SuggestNextMealOutput | null;
}
const picksStore = persistedPeek<Picks>("food-picks");

/**
 * Everything the sheet opens with, in one go so it appears at once. The food page asks for it ahead of time. Each part is
 * an extra: offline or failing it's just empty. `meals` off (Food suggestions) asks for the foods only.
 */
export function getPicks(date: string, at: Date, today: string, meals: boolean): Promise<Picks> {
    const load = async (): Promise<Picks> => {
        const [recent, usual, suggestions] = await Promise.all([
            getRecentFoods(today, at).catch(() => []),
            meals ? getUsualMeals(at).catch(() => null) : null,
            // What's left only means something today; a past day just gets its usual meal.
            meals && date === today ? getSuggestions(date, at).catch(() => null) : null,
        ]);
        return { date, hour: at.getHours(), recent, usual, suggestions };
    };
    return picksStore.track(load());
}

/** The picks already loaded for this day and hour. */
export function peekPicks(date: string, at: Date): Picks | undefined {
    const picks = picksStore.read();
    return picks?.date === date && picks.hour === at.getHours() ? picks : undefined;
}

/** One food at the right amount to round off the plate (#182). */
export async function getCompletePlate(date: string, at: Date, plate: { foodId: string; grams: number }[]): Promise<PlateOfferData[]> {
    const items = plate.map(p => `plate=${p.foodId}:${p.grams}`).join("&");
    const url = `food/next-meal/complete?date=${date}&at=${encodeURIComponent(localIso(at))}&${items}`;
    return (await fetchFromServer<CompletePlateOutput>(url, "GET")).offers;
}

/** `2026-12-11T14:05:00+01:00`: the moment with the browser's own offset, so the server can work in local hours. */
function localIso(d: Date): string {
    const pad = (n: number) => String(Math.abs(n)).padStart(2, "0");
    const offset = -d.getTimezoneOffset();
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:00`
        + `${offset < 0 ? "-" : "+"}${pad(Math.trunc(offset / 60))}:${pad(offset % 60)}`;
}

/**
 * What Bloom thinks you burn a day, with the weekly intake, expenditure and weight trend behind it (#110). Null when
 * Nutrition or Expenditure estimate is off. Kept on the device for offline starts.
 */
export async function getExpenditure(today: string, weeks = 12): Promise<ExpenditureData | null> {
    const out = await offlineCache.withFallback(`food:expenditure:${weeks}`,
        () => fetchFromServer<GetExpenditureOutput>(`food/expenditure?today=${today}&weeks=${weeks}`, "GET"));
    return out.expenditure;
}

let _savedMeals: Promise<SavedMealData[]> | null = null;

/** Your saved meals, by name. Cached for the visit and on the device. */
export function getSavedMeals(): Promise<SavedMealData[]> {
    _savedMeals ??= remember(offlineCache.withFallback("food:saved-meals", () => fetchFromServer<ListSavedMealsOutput>("food/saved-meals", "GET"))
        .then(o => o.meals)
        .catch(e => { _savedMeals = null; throw e; }));
    return _savedMeals;
}

export async function createSavedMeal(body: CreateSavedMealBody): Promise<SavedMealData> {
    const meal = await fetchFromServer<SavedMealData>("food/saved-meals", "POST", body);
    _savedMeals = null;
    return meal;
}

export async function updateSavedMeal(id: string, body: UpdateSavedMealBody): Promise<SavedMealData> {
    const meal = await fetchFromServer<SavedMealData>(`food/saved-meals/${id}`, "PUT", body);
    _savedMeals = null;
    return meal;
}

export async function deleteSavedMeal(id: string): Promise<void> {
    await fetchFromServer<void>(`food/saved-meals/${id}`, "DELETE");
    _savedMeals = null;
}

/** What to buy for the food planned from `now` on. Kept on the device: shops have bad reception. */
export async function getShoppingList(from: string, now: Date, days: number): Promise<ShoppingItemData[]> {
    const { items } = await offlineCache.withFallback(`food:shopping:${days}`,
        () => fetchFromServer<GetShoppingListOutput>(`food/shopping-list?from=${from}&at=${encodeURIComponent(localIso(now))}&days=${days}`, "GET"));
    return items.filter(i => i.until >= from);
}

export async function createRecipe(body: RecipeBody): Promise<FoodData> {
    const food = await fetchFromServer<FoodData>("food/recipes", "POST", body);
    _foods = null;
    return food;
}

export async function updateRecipe(id: string, body: RecipeBody): Promise<FoodData> {
    const food = await fetchFromServer<FoodData>(`food/recipes/${id}`, "PUT", body);
    _foods = null;
    return food;
}

// ── MacroFactor import (#68) ──────────────────────────────────────────────────

/** Imports what was read from a MacroFactor export as one undoable import; a newer export updates the days it shares. */
export async function importMacroFactor(body: ImportMacroFactorBody): Promise<ImportMacroFactorOutput> {
    const out = await fetchFromServer<ImportMacroFactorOutput>("food/import/macrofactor", "POST", body);
    if (body.weights.length) forgetBody();
    return out;
}

/** Burn, intake and balance per day for the weeks ending with `date`'s (#260). Null when switched off. */
export async function getEnergyBalance(today: string, date = today, weeks = 1): Promise<EnergyBalanceData | null> {
    const out = await offlineCache.withFallback(`food:energy-balance:${date}:${weeks}`,
        () => fetchFromServer<GetEnergyBalanceOutput>(`food/energy-balance?today=${today}&date=${date}&weeks=${weeks}`, "GET"));
    return out.balance;
}

/** Where weight goes from a steady intake, with a range (#305). Writes nothing. */
export async function projectWeight(body: ProjectWeightBody): Promise<WeightProjectionData | null> {
    return (await fetchFromServer<ProjectWeightOutput>("food/what-if", "POST", body, { invalidates: false })).projection;
}
