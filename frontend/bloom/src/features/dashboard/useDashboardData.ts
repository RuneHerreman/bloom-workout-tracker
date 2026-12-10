import { useEffect, useState } from "react";
import { getBody, localToday, type BodyEntry } from "../body/api.ts";
import { getHealth, type HealthData } from "../health/api.ts";
import { getExpenditure, getFoodDay, getFoodDays, getTargets } from "../food/api.ts";
import { shiftDate } from "../food/timeline.ts";
import type { ExpenditureData, FoodDaySummaryData, NutrientsData, NutritionTargetsData } from "../food/types.ts";
import { weightTrend } from "../../utils/bodyMath.ts";

export interface TodayFood { totals: NutrientsData; targets: NutritionTargetsData | null }

/** Loaded, or not there: `undefined` while loading, `null` when it failed or the feature is off. */
export interface DashboardData {
    food: TodayFood | null | undefined;
    body: BodyEntry[] | null | undefined;
    health: HealthData | null | undefined;
    expenditure: ExpenditureData | null | undefined;
    /** The last 30 days of food, oldest first. */
    foodDays: FoodDaySummaryData[] | null | undefined;
}

/**
 * Everything the dashboard shows besides training, each part fetched on its own (a slow health sync doesn't hold up
 * the food ring) and only when its module is on: off means no work in the background either.
 */
export function useDashboardData(on: { nutrition: boolean; healthData: boolean; expenditure: boolean }): DashboardData {
    const today = localToday();
    const [food, setFood] = useState<TodayFood | null | undefined>(undefined);
    const [body, setBody] = useState<BodyEntry[] | null | undefined>(undefined);
    const [health, setHealth] = useState<HealthData | null | undefined>(undefined);
    const [expenditure, setExpenditure] = useState<ExpenditureData | null | undefined>(undefined);
    const [foodDays, setFoodDays] = useState<FoodDaySummaryData[] | null | undefined>(undefined);

    useEffect(() => {
        let live = true;
        const set = <T,>(fn: (v: T) => void) => (v: T) => { if (live) fn(v); };
        if (on.nutrition) {
            Promise.all([getFoodDay(today), getTargets(today)])
                .then(([d, t]) => ({ totals: d.totals, targets: t }))
                .then(set(setFood), () => set(setFood)(null));
            getFoodDays(shiftDate(today, -29), 30).then(set(setFoodDays), () => set(setFoodDays)(null));
        }
        if (on.nutrition && on.expenditure) getExpenditure(today, 8).then(set(setExpenditure), () => set(setExpenditure)(null));
        if (on.healthData) getHealth(shiftDate(today, -13), today).then(set(setHealth), () => set(setHealth)(null));
        getBody().then(set(setBody), () => set(setBody)(null));
        return () => { live = false; };
    }, [today, on.nutrition, on.healthData, on.expenditure]);

    // A module that's off has nothing to show (and fetched nothing).
    return {
        food: on.nutrition ? food : null,
        body,
        health: on.healthData ? health : null,
        expenditure: on.nutrition && on.expenditure ? expenditure : null,
        foodDays: on.nutrition ? foodDays : null,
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
