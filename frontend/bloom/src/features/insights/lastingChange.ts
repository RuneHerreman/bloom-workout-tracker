import { usePreferences } from "../../context/PreferencesContext.tsx";
import type { ChartStep } from "../../components/charts/TimeChart.tsx";
import { getLastingChange, type LastingChangeData, type WatchedMetric } from "../health/api.ts";
import type { MetricKey } from "./metrics.ts";
import { useLoad } from "./metric/useLoad.ts";
import { OVERLAYS } from "./overlay/overlays.ts";
import { readingText } from "./overlay/useOverlay.ts";
import { toMs } from "./range.ts";
import { locale, t } from "../../i18n/index.ts";

/** The metrics that are watched for a lasting change (#397), and what the server calls them. */
export const WATCHED: Partial<Record<MetricKey, WatchedMetric>> = {
    "resting-hr": "RestingHr", hrv: "Hrv", sleep: "Sleep", "respiratory-rate": "RespiratoryRate", steps: "Steps",
};

/** Up to how many days on each side an average is over (`LastingChanges.WindowDays` on the server). */
const WINDOW_DAYS = 60;
const DAY = 86_400_000;

const day = (date: string) => new Date(toMs(date)).toLocaleDateString(locale(), {
    day: "numeric", month: "short", year: date.slice(0, 4) === String(new Date().getFullYear()) ? undefined : "numeric",
});

/** What changed and since when. Never why: Bloom can't know (lastingChange.test.ts checks every language). */
export function lastingChangeText(metric: MetricKey, change: LastingChangeData): string {
    const format = OVERLAYS.find(o => o.key === metric)!.format;
    const say = (v: number) => readingText(format(metric === "sleep" ? v / 60 : v, "Day"));
    const values = { date: day(change.since), after: say(change.after), before: say(change.before) };
    const up = change.after > change.before;
    if (metric === "sleep") return up ? t("Longer since {date}: {after}, before {before}", values) : t("Shorter since {date}: {after}, before {before}", values);
    return up ? t("Higher since {date}: {after}, before {before}", values) : t("Lower since {date}: {after}, before {before}", values);
}

/** The lasting change on a metric's graph between two dates: its two levels to draw, and the same in words. */
export function useLastingChange(metric: MetricKey | null, from: string | undefined, to: string | undefined): { step: ChartStep; text: string } | null {
    const { modules, feedback } = usePreferences().preferences;
    const watched = metric && modules.healthData && feedback.lastingChanges ? WATCHED[metric] : undefined;
    const { data } = useLoad(watched && from && to ? `lasting-change|${watched}|${from}|${to}` : null, () => getLastingChange(watched!, from!, to!));
    if (!watched || !data) return null;
    const at = toMs(data.since), unit = metric === "sleep" ? 60 : 1;
    return {
        step: { at, from: at - WINDOW_DAYS * DAY, to: at + WINDOW_DAYS * DAY, before: data.before / unit, after: data.after / unit },
        text: lastingChangeText(metric!, data),
    };
}
