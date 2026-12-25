import { useFeature } from "../../context/PreferencesContext.tsx";
import { getMe, lastUser } from "../auth/api.ts";
import { localToday } from "../body/api.ts";
import { createSwrCache, lastingStorage } from "../../utils/swrCache.ts";
import { useSwr } from "../../utils/useSwr.ts";
import { getInsightsOverview, type GetInsightsOverviewOutput } from "./api.ts";

export type Overview = GetInsightsOverviewOutput;

/**
 * The last overview per user: shown at once on a return visit (also after the app was closed, since working it out
 * takes a while on a long history), refreshed behind it, dropped by any write and on logout.
 */
const overviewCache = createSwrCache<Overview>("insights-overview", lastingStorage());

/**
 * What the index tiles draw, in one call. `data` is undefined only until the very first answer; after that the
 * previous one stands in while a fresh one loads. `failed`: it didn't come; `retry` asks again.
 */
export function useOverview() {
    const nutrition = useFeature("nutrition"), health = useFeature("healthData"), cardio = useFeature("cardio"), science = useFeature("trainingScience");
    // The settings say which sections the server works out; a change of them asks again.
    return useSwr(overviewCache, lastUser()?.id, () => getInsightsOverview(localToday()), [nutrition, health, cardio, science]);
}

/** Gets the overview ready before Insights is opened; only when there is none yet (it takes the server a while). */
export async function prefetchOverview(): Promise<void> {
    const { id } = await getMe();
    if (overviewCache.read(id)) return;
    const token = overviewCache.begin();
    overviewCache.write(id, await getInsightsOverview(localToday()), token);
}
