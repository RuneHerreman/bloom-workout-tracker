import { fetchFromServer, remember } from "../../assets/js/data/apiClient.ts";
import type {
    DatabaseFoodBody, FoodBody, FoodData, FoodDayData, FoodDayStatus, GetNutritionTargetsOutput, NutritionTargetsData,
    SaveDatabaseFoodOutput, SearchFoodsOutput, SetNutritionTargetsBody, UpdateFoodEntryBody, UpdateFoodEntryOutput,
} from "../../assets/js/data/apiTypes.ts";
import { offlineCache } from "../../offline/offlineCache.ts";

export type { FoodData, FoodDayData, NutritionTargetsData };

let _foods: Promise<FoodData[]> | null = null;

/** Your foods, by name. Cached for the visit and on the device, so search works offline. */
export function getFoods(): Promise<FoodData[]> {
    _foods ??= remember(offlineCache.withFallback("food:foods", () => fetchFromServer<FoodData[]>("food/foods", "GET"))
        .catch(e => { _foods = null; throw e; }));
    return _foods;
}

export async function createFood(body: FoodBody): Promise<FoodData> {
    const food = await fetchFromServer<FoodData>("food/foods", "POST", body);
    _foods = null;
    return food;
}

/** Your foods and Open Food Facts products for a name, brand or barcode. Needs the server (and it the internet). */
export function searchFoods(query: string): Promise<SearchFoodsOutput> {
    return fetchFromServer<SearchFoodsOutput>(`food/search?q=${encodeURIComponent(query)}`, "GET");
}

/** Saves a product to your foods; a product saved before returns that copy. */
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

export function updateFoodEntry(date: string, entryId: string, body: UpdateFoodEntryBody): Promise<UpdateFoodEntryOutput> {
    return fetchFromServer<UpdateFoodEntryOutput>(`food/days/${date}/entries/${entryId}`, "PUT", body);
}

export function deleteFoodEntry(date: string, entryId: string): Promise<FoodDayData> {
    return fetchFromServer<FoodDayData>(`food/days/${date}/entries/${entryId}`, "DELETE");
}

export function setFoodDayStatus(date: string, status: FoodDayStatus): Promise<FoodDayData> {
    return fetchFromServer<FoodDayData>(`food/days/${date}/status`, "PUT", { status });
}

let _targets: Promise<NutritionTargetsData | null> | null = null;

/** Your daily targets, or null until you set them. */
export function getTargets(): Promise<NutritionTargetsData | null> {
    _targets ??= remember(offlineCache.withFallback("food:targets", () => fetchFromServer<GetNutritionTargetsOutput>("food/targets", "GET"))
        .then(o => o.targets)
        .catch(e => { _targets = null; throw e; }));
    return _targets;
}

export async function setTargets(body: SetNutritionTargetsBody): Promise<NutritionTargetsData> {
    const targets = await fetchFromServer<NutritionTargetsData>("food/targets", "PUT", body);
    _targets = Promise.resolve(targets);
    return targets;
}
