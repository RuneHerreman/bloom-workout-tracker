import { getFoodDays } from "../food/api.ts";
import { shiftDate } from "../food/timeline.ts";
import type { FoodDaySummaryData } from "../food/types.ts";
import { toMs } from "./range.ts";

/** The API gives at most 400 days a call. */
const CHUNK = 400;

/** Every day's food from `from` to `to`, in as many calls as that takes. */
export async function foodDays(from: string, to: string): Promise<FoodDaySummaryData[]> {
    const total = Math.round((toMs(to) - toMs(from)) / 86_400_000) + 1;
    const calls: Promise<FoodDaySummaryData[]>[] = [];
    for (let i = 0; i < total; i += CHUNK) calls.push(getFoodDays(shiftDate(from, i), Math.min(CHUNK, total - i)));
    return (await Promise.all(calls)).flat();
}
