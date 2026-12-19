import { usePreferences } from "../../context/PreferencesContext.tsx";
import type { InsightTopic } from "../settings/types.ts";
import { localToday } from "../body/api.ts";
import { associationsPath, getAssociations, peekSeries, type AssociationsData, type GetAssociationsOutput, type DetectableInsight, type InsightData } from "./api.ts";
import { isNight, knows, knowsDetectable } from "./insightText.ts";
import { useLoad } from "./metric/useLoad.ts";

export type InsightOutcome = "Strength" | "Volume" | "RunningPace" | "NightHrv" | "NightRestingHr" | "NightSleep";

/** What a page shows: these outcomes (all when left out), and only this topic or these topics (any when left out). */
export interface InsightFilter {
    outcomes?: InsightOutcome[];
    topic?: InsightTopic | InsightTopic[];
}

/** Insights and Training science are both on. */
export function useInsightsOn(): boolean {
    const { preferences, loaded } = usePreferences();
    return loaded && preferences.feedback.insights && preferences.modules.trainingScience;
}

/** The engine's answer for a filter; not asked for at all when switched off or the filter's topic is muted. */
function useAssociations(filter: InsightFilter) {
    const on = useInsightsOn();
    const { preferences, loaded } = usePreferences();
    const muted = preferences.feedback.mutedInsightTopics;
    const topics = filter.topic ? [filter.topic].flat() : [];
    const live = on && !(topics.length > 0 && topics.every(x => muted.includes(x)));
    const path = associationsPath(localToday());
    const { data, loading } = useLoad(live ? path : null, () => getAssociations(localToday()), () => peekSeries<GetAssociationsOutput>(path));
    const waiting = !loaded && preferences.feedback.insights && preferences.modules.trainingScience;
    return { associations: live ? data?.associations ?? null : null, loading: live ? loading : waiting, muted };
}

/**
 * The nights (#322) are only shown where they're asked for: a page without an outcome filter is about training, and
 * "after 10 g of alcohol your HRV was lower" has no place on the calories page.
 */
const matches = (x: { outcome: string; topic: InsightTopic | null }, f: InsightFilter) =>
    (f.outcomes ? (f.outcomes as string[]).includes(x.outcome) : !isNight(x)) && (!f.topic || (x.topic != null && [f.topic].flat().includes(x.topic)));

/** The insights for a filter, the surest first, without muted topics. */
export function pickInsights(a: AssociationsData | null, filter: InsightFilter, muted: InsightTopic[]): InsightData[] {
    return (a?.insights ?? []).filter(i => knows(i) && matches(i, filter) && !(i.topic && muted.includes(i.topic)));
}

/**
 * How big a link the data could have found, for what was tested without an insight: the smallest per outcome and topic.
 * Not for a topic that has an insight for that outcome.
 */
export function pickDetectable(a: AssociationsData | null, filter: InsightFilter, muted: InsightTopic[]): DetectableInsight[] {
    if (!a) return [];
    const keyOf = (x: { outcome: string; topic: string | null; predictor: string }) => `${x.outcome}.${x.topic ?? x.predictor}`;
    const found = new Set(a.insights.map(keyOf));
    const smallest = new Map<string, DetectableInsight>();
    for (const d of a.detectable) {
        if (!matches(d, filter) || !knowsDetectable(d) || (d.topic && muted.includes(d.topic)) || found.has(keyOf(d))) continue;
        const best = smallest.get(keyOf(d));
        if (!best || d.effect < best.effect) smallest.set(keyOf(d), d);
    }
    return [...smallest.values()];
}

/** The insights to show, the surest first; none while `loading`, when it fails or when switched off. */
export function useInsights(filter: InsightFilter = {}): { insights: InsightData[]; loading: boolean } {
    const { associations, loading, muted } = useAssociations(filter);
    return { insights: pickInsights(associations, filter, muted), loading };
}

/** Training days still needed before insights can be worked out; null once there are enough, or when switched off (#249). */
export function useDaysNeeded(filter: InsightFilter = {}): number | null {
    const { associations: a } = useAssociations(filter);
    return a?.state === "NotEnoughData" ? Math.max(1, a.neededDays - a.days) : null;
}

/** What running insights still need (`RestingHr`, `MaxHr`), on a page that shows them (#313). */
export function useRunningNeeds(filter: InsightFilter = {}): string[] {
    return pickRunningNeeds(useAssociations(filter).associations, filter);
}

export const pickRunningNeeds = (a: AssociationsData | null, filter: InsightFilter): string[] =>
    filter.outcomes?.includes("RunningPace") ? a?.runningNeeds ?? [] : [];

/** The smallest link that could have shown up where nothing did (#249), for a filter. */
export function useDetectable(filter: InsightFilter = {}): DetectableInsight[] {
    const { associations, muted } = useAssociations(filter);
    return pickDetectable(associations, filter, muted);
}
