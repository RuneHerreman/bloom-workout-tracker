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

/** The insights to show, the surest first; none while loading, when it fails or when switched off. */
export function useInsights(outcome?: string): InsightData[] {
    const on = useInsightsOn();
    const muted = usePreferences().preferences.feedback.mutedInsightTopics;
    const path = associationsPath(localToday());
    const { data } = useLoad(on ? path : null, () => getAssociations(localToday()), () => peekSeries<GetAssociationsOutput>(path));
    if (!on) return [];
    return (data?.associations?.insights ?? [])
        .filter(i => knows(i) && (!outcome || i.outcome === outcome) && !(i.topic && muted.includes(i.topic)));
}
