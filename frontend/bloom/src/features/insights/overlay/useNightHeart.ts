import { getHeartRateDay, type HeartRateDayData, type SleepNightData, type SleepStageKind } from "../../health/api.ts";
import { useLoad } from "../metric/useLoad.ts";
import { fmt } from "../pages/shared.ts";
import { nightAverage, nightHeart, stageHeart, type NightPoint } from "./nightHeart.ts";
import { readingText, restOf, useOverlayParam, type OverlayState } from "./useOverlay.ts";
import { nightReadingAt } from "../../../components/charts/nightReading.ts";
import { locale, t } from "../../../i18n/index.ts";

const HEART = { key: "heart-rate", title: t("Heart rate") };
const STAGE_OF: Record<string, SleepStageKind> = { deepMin: "Deep", remMin: "Rem", lightMin: "Light", awakeMin: "Awake" };
const localDate = (iso: string) => new Date(iso).toLocaleDateString("sv-SE");
const utcDate = (iso: string) => new Date(iso).toISOString().slice(0, 10);
const clock = (ms: number) => new Date(ms).toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" });
const bpm = (v: number | null) => (v == null ? { value: "–" } : { value: fmt(v), unit: "bpm" });

/**
 * Heart rate over a night's stages (#389). Offered on a night with readings that day; if the night itself turns out to
 * have none, the choice goes away again. The readings are only loaded once it is on.
 */
export function useNightHeart(night: SleepNightData | null, days: HeartRateDayData[] | undefined): { state: OverlayState; points: NightPoint[] } | null {
    const [asked, pick] = useOverlayParam();
    const measured = !!night && !!days?.some(d => [night.start, night.end].some(at => [localDate(at), utcDate(at)].includes(d.date)));
    const on = measured && asked === HEART.key;
    const dates = night ? [...new Set([localDate(night.start), localDate(night.end)])] : [];
    const { data, loading, error } = useLoad(on ? `night-heart:${dates.join(":")}` : null, () => Promise.all(dates.map(getHeartRateDay)));
    if (!measured) return null;
    const points = on && data ? nightHeart(data, night) : [];
    if (on && data && !points.length) return null;
    return {
        points,
        state: {
            suggested: [HEART], others: [], picked: on ? HEART : null, pick,
            overlay: !on ? null : {
                label: HEART.title,
                rest: restOf(HEART.title, { loading, error }, bpm(nightAverage(points))),
                // At the cursor's own minute, named, as the headline is about the whole stretch.
                at: (_, min) => (min == null ? bpm(null) : { label: `${HEART.title} · ${clock(Date.parse(night.start) + min * 60_000)}`, ...bpm(nightReadingAt(points, min)?.value ?? null) }),
                row: r => readingText(bpm(STAGE_OF[r.key] ? stageHeart(points, night.stages, STAGE_OF[r.key]) : null)),
            },
        },
    };
}
