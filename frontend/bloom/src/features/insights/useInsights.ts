import { usePreferences } from "../../context/PreferencesContext.tsx";
import { localToday } from "../body/api.ts";
import { associationsPath, getAssociations, peekSeries, type GetAssociationsOutput, type DetectableInsight, type InsightData } from "./api.ts";
import { knows, knowsDetectable } from "./insightText.ts";
import { useLoad } from "./metric/useLoad.ts";

/** Insights and Training science are both on. */
export function useInsightsOn(): boolean {
    const { preferences, loaded } = usePreferences();
    return loaded && preferences.feedback.insights && preferences.modules.trainingScience;
}

/** The insights to show, the surest first; none while `loading`, when it fails or when switched off. */
export function useInsights(outcome?: string): { insights: InsightData[]; loading: boolean } {
    const on = useInsightsOn();
    const { preferences, loaded } = usePreferences();
    const muted = preferences.feedback.mutedInsightTopics;
    const path = associationsPath(localToday());
    const { data, loading } = useLoad(on ? path : null, () => getAssociations(localToday()), () => peekSeries<GetAssociationsOutput>(path));
    if (!on) return { insights: [], loading: !loaded && preferences.feedback.insights && preferences.modules.trainingScience };
    const insights = (data?.associations?.insights ?? [])
        .filter(i => knows(i) && (!outcome || i.outcome === outcome) && !(i.topic && muted.includes(i.topic)));
    return { insights, loading };
}

/** Training days still needed before insights can be worked out; null once there are enough, or when switched off (#249). */
export function useDaysNeeded(): number | null {
    const on = useInsightsOn();
    const path = associationsPath(localToday());
    const { data } = useLoad(on ? path : null, () => getAssociations(localToday()), () => peekSeries<GetAssociationsOutput>(path));
    const a = data?.associations;
    return on && a?.state === "NotEnoughData" ? Math.max(1, a.neededDays - a.days) : null;
}

/**
 * How big a link the data could have found, for what was tested without an insight: the smallest per topic, for one outcome.
 * Not for a topic that has an insight.
 */
export function useDetectable(outcome: "Strength" | "RunningPace"): DetectableInsight[] {
    const on = useInsightsOn();
    const { preferences } = usePreferences();
    const muted = preferences.feedback.mutedInsightTopics;
    const path = associationsPath(localToday());
    const { data } = useLoad(on ? path : null, () => getAssociations(localToday()), () => peekSeries<GetAssociationsOutput>(path));
    if (!on || !data?.associations) return [];
    const topicOf = (x: { topic: string | null; predictor: string }) => x.topic ?? x.predictor;
    const found = new Set(data.associations.insights.filter(i => i.outcome === outcome).map(topicOf));
    const smallest = new Map<string, DetectableInsight>();
    for (const d of data.associations.detectable) {
        if (d.outcome !== outcome || !knowsDetectable(d) || (d.topic && muted.includes(d.topic)) || found.has(topicOf(d))) continue;
        const best = smallest.get(topicOf(d));
        if (!best || d.effect < best.effect) smallest.set(topicOf(d), d);
    }
    return [...smallest.values()];
}
