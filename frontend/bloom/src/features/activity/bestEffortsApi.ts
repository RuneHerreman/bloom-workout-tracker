import { fetchFromServer } from "../../assets/js/data/apiClient.ts";
import type { components } from "../../assets/js/data/api.gen.ts";
import { exerciseQuery } from "./api.ts";
import { normalizeEffort, normalizeRecord, type BestEffort, type EffortRecord } from "./bestEfforts.ts";

/**
 * The best efforts of one activity, in catalogue order (empty when it has none). PR flags depend on the user's other
 * activities, so this is fetched fresh each time. 404 when the workout has no usable route.
 */
export async function getRouteBestEfforts(workoutId: string, exercise?: number): Promise<BestEffort[]> {
    const o = await fetchFromServer<components["schemas"]["GetRouteBestEffortsOutput"]>(
        `routes/${encodeURIComponent(workoutId)}/best-efforts${exerciseQuery(exercise)}`, "GET");
    return o.efforts.map(normalizeEffort);
}

/** The user's personal records over every activity, with how each progressed. */
export async function getBestEfforts(): Promise<EffortRecord[]> {
    const o = await fetchFromServer<components["schemas"]["GetBestEffortsOutput"]>("routes/best-efforts", "GET");
    return o.records.map(normalizeRecord);
}
