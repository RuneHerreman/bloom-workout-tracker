import { fetchFromServer } from "../../assets/js/data/apiClient.ts";
import type { GetYearInReviewOutput } from "../../assets/js/data/apiTypes.ts";

export type YearInReview = GetYearInReviewOutput;

const cache = new Map<number, Promise<YearInReview>>();

/** The story of a calendar year. A year that is over doesn't change, so it's kept for the session; this year is always fetched fresh. */
export function getYearInReview(year: number): Promise<YearInReview> {
    const request = () => fetchFromServer<YearInReview>(`review/year/${year}`, "GET");
    if (year >= new Date().getFullYear()) return request();

    let hit = cache.get(year);
    if (!hit) {
        hit = request().catch(e => { cache.delete(year); throw e; });
        cache.set(year, hit);
    }
    return hit;
}
