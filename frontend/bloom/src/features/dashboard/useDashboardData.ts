import { getBody, localToday, type BodyEntry } from "../body/api.ts";
import { getHealth, type HealthData } from "../health/api.ts";
import { getEnergyBalance, getExpenditure, getFoodDay, getFoodDays, getTargets } from "../food/api.ts";
import { getGoals, type GoalData } from "../goals/api.ts";
import { shiftDate } from "../food/timeline.ts";
import type { EnergyBalanceData, ExpenditureData, FoodDaySummaryData, NutrientsData, NutritionTargetsData } from "../food/types.ts";
import { weightTrend } from "../../utils/bodyMath.ts";
import { createSwrCache } from "../../utils/swrCache.ts";
import { useSwr } from "../../utils/useSwr.ts";

export interface TodayFood { totals: NutrientsData; targets: NutritionTargetsData | null }

/** Loaded, or not there: `undefined` while loading, `null` when it failed or the feature is off. */
export interface DashboardData {
    food: TodayFood | null | undefined;
    body: BodyEntry[] | null | undefined;
    health: HealthData | null | undefined;
    expenditure: ExpenditureData | null | undefined;
    energy: EnergyBalanceData | null | undefined;
    /** The last 30 days of food, oldest first. */
    foodDays: FoodDaySummaryData[] | null | undefined;
    goals: GoalData[] | null | undefined;
}

// The last answer per part and user: the dashboard shows it at once on a return visit and refreshes it behind
// (any write drops them all, see swrCache). A part is fetched on its own, so a slow health sync doesn't hold up the food ring.
const foodCache = createSwrCache<TodayFood>("dashboard-food");
const foodDaysCache = createSwrCache<FoodDaySummaryData[]>("dashboard-food-days");
const bodyCache = createSwrCache<BodyEntry[]>("dashboard-body");
const healthCache = createSwrCache<HealthData>("dashboard-health");
const expenditureCache = createSwrCache<ExpenditureData>("dashboard-expenditure");
const energyCache = createSwrCache<EnergyBalanceData>("dashboard-energy");
const goalsCache = createSwrCache<GoalData[]>("dashboard-goals");

/** Resolves to `null` for a part that is off: nothing is fetched. */
const when = <T,>(on: boolean, load: () => Promise<T>) => (): Promise<T | null> => (on ? load() : Promise.resolve(null));

/**
 * Everything the dashboard shows besides training, each part fetched on its own and only when its module is on:
 * off means no work in the background either.
 */
export function useDashboardData(userId: string | undefined, on: { nutrition: boolean; healthData: boolean; expenditure: boolean; energy: boolean; goals: boolean }): DashboardData {
    const today = localToday();
    const usePart = <T,>(cache: ReturnType<typeof createSwrCache<T>>, enabled: boolean, load: () => Promise<T>): T | null | undefined => {
        const { data, failed } = useSwr<T | null>(cache as ReturnType<typeof createSwrCache<T | null>>, userId, when(enabled, load), [today, enabled]);
        return !enabled ? null : data ?? (failed ? null : undefined);
    };
    return {
        food: usePart(foodCache, on.nutrition, () => Promise.all([getFoodDay(today), getTargets(today)]).then(([d, t]) => ({ totals: d.totals, targets: t.targets }))),
        foodDays: usePart(foodDaysCache, on.nutrition, () => getFoodDays(shiftDate(today, -29), 30)),
        expenditure: usePart(expenditureCache, on.nutrition && on.expenditure, () => getExpenditure(today, 8)),
        energy: usePart(energyCache, on.nutrition && on.energy, () => getEnergyBalance(today, today, 8)),
        health: usePart(healthCache, on.healthData, () => getHealth(shiftDate(today, -13), today)),
        body: usePart(bodyCache, true, () => getBody()),
        goals: usePart(goalsCache, on.goals, () => getGoals()),
    };
}

const dayIndex = (date: string) => Math.round(Date.parse(`${date}T00:00:00Z`) / 86_400_000);

export interface WeightSummary {
    /** The trend today (the last weigh-in's), kg. */
    trendKg: number;
    /** How the trend moved over the last 7 days, kg; null without a weigh-in that far back. */
    weekChangeKg: number | null;
    /** The last 30 days: the trend per weigh-in and the weigh-ins themselves. */
    line: number[];
    dots: number[];
}

/** The smoothed weight trend (as on the Body page): where it is, how it moved this week, its last month. */
export function summarizeWeight(entries: BodyEntry[], today = localToday()): WeightSummary | null {
    if (entries.length === 0) return null;
    const points = entries.map(e => ({ day: dayIndex(e.date), kg: e.weightKg }));
    const trend = weightTrend(points);
    const sorted = [...points].sort((a, b) => a.day - b.day);
    const now = dayIndex(today);
    const last = trend[trend.length - 1];
    let weekAgo: number | null = null;
    sorted.forEach((p, i) => { if (p.day <= now - 7) weekAgo = trend[i]; });
    const recent = sorted.map((p, i) => ({ p, t: trend[i] })).filter(x => x.p.day > now - 30);
    return {
        trendKg: last,
        weekChangeKg: weekAgo == null ? null : last - weekAgo,
        line: recent.map(x => x.t),
        dots: recent.map(x => x.p.kg),
    };
}

/** The last `days` dates up to today, oldest first. */
export function lastDays(days: number, today = localToday()): string[] {
    return Array.from({ length: days }, (_, i) => shiftDate(today, i - days + 1));
}
