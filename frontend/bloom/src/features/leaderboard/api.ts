import { fetchFromServer } from "../../assets/js/data/apiClient.ts";
import {t} from "../../i18n/index.ts";

export interface LeaderboardEntry {
    username: string;
    isCurrentUser: boolean;
    totalVolumeKg: number;
    newPrs: number;
    activeDays: number;
    workouts: number;
    /** You opted out: only ever set on your own entry, which nobody else sees. */
    isHidden: boolean;
}

export interface Leaderboard {
    year: number;
    month: number;
    entries: LeaderboardEntry[];
}

export type LeaderboardMetric = "volume" | "prs" | "days";

export const METRICS: { value: LeaderboardMetric; label: string; unit: string; describe: string; none: string }[] = [
    { value: "volume", label: t("Volume"),      unit: "kg",   describe: t("Reps × weight over working sets"), none: t("No lifting") },
    { value: "prs",    label: t("New PRs"),     unit: "PRs",  describe: t("Exercises where you beat your previous best"), none: t("No new PRs") },
    { value: "days",   label: t("Active days"), unit: "days", describe: t("Days with at least one workout"), none: t("No workouts") },
];

export function metricValue(e: LeaderboardEntry, m: LeaderboardMetric): number {
    return m === "volume" ? e.totalVolumeKg : m === "prs" ? e.newPrs : e.activeDays;
}

const cache = new Map<string, Promise<Leaderboard>>();

/** Cached past months carry your old visibility; drop them when it changes. */
export function clearLeaderboardCache(): void {
    cache.clear();
}

/** Past months are immutable enough to cache for the session; the current month is always fetched fresh. */
export function getLeaderboard(year: number, month: number): Promise<Leaderboard> {
    const path = `leaderboard?year=${year}&month=${month}`;
    const now = new Date();
    if (year === now.getUTCFullYear() && month === now.getUTCMonth() + 1) {
        return fetchFromServer<Leaderboard>(path, "GET");
    }
    const key = `${year}-${month}`;
    let p = cache.get(key);
    if (!p) {
        p = fetchFromServer<Leaderboard>(path, "GET")
            .catch(e => { cache.delete(key); throw e; });
        cache.set(key, p);
    }
    return p;
}
