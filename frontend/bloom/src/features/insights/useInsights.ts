import { usePreferences } from "../../context/PreferencesContext.tsx";
import { localToday } from "../body/api.ts";
import { associationsPath, getAssociations, peekSeries, type GetAssociationsOutput, type InsightData } from "./api.ts";
import { knows } from "./insightText.ts";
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
