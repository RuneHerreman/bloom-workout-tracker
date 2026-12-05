import { fetchFromServer } from "../../assets/js/data/apiClient.ts";
import type { GetPeriodSummaryOutput } from "../../assets/js/data/apiTypes.ts";
import { toIsoDate } from "./weeks.ts";

export type PeriodSummary = GetPeriodSummaryOutput;

const cache = new Map<string, Promise<PeriodSummary>>();

/**
 * Review of the days from..to (yyyy-MM-dd, inclusive) against the period before and the four before that.
 * A period that is over doesn't change, so it's kept for the session; one still running is always fetched fresh.
 */
export function getPeriodSummary(from: string, to: string): Promise<PeriodSummary> {
    const request = () => fetchFromServer<PeriodSummary>(`review/period?from=${from}&to=${to}`, "GET");
    if (to >= toIsoDate(new Date())) return request();

    const key = `${from}|${to}`;
    let hit = cache.get(key);
    if (!hit) {
        hit = request().catch(e => { cache.delete(key); throw e; });
        cache.set(key, hit);
    }
    return hit;
}
