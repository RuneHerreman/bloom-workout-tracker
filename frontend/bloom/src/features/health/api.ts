import { fetchFromServer, remember, peek } from "../../assets/js/data/apiClient.ts";
import { timeZone } from "../../i18n/index.ts";
import { offlineCache } from "../../offline/offlineCache.ts";

/** One day of movement from the preferred source. */
export interface DailyActivityData {
    /** yyyy-MM-dd */
    date: string;
    source: string;
    steps: number | null;
    activeKcal: number | null;
    distanceM: number | null;
    floors: number | null;
    activeMinutes: number | null;
}

/** One sleep; `date` is the local date of waking up. */
export interface SleepSessionData {
    date: string;
    source: string;
    startUtc: string;
    endUtc: string;
    utcOffsetMinutes: number;
    asleepMin: number;
    awakeMin: number | null;
    lightMin: number | null;
    deepMin: number | null;
    remMin: number | null;
    efficiencyPct: number | null;
    score: number | null;
    /** Local time of day the sleep started, "HH:mm:ss". */
    bedtime: string;
    /** Local time of day it ended. */
    wakeTime: string;
}

export interface HeartMetricsData {
    date: string;
    source: string;
    restingHr: number | null;
    hrvRmssdMs: number | null;
    spO2Pct: number | null;
    respiratoryRate: number | null;
    skinTempDeltaC: number | null;
    vo2Max?: number | null;
}

/** One day's heart rate (UTC day) from the preferred source: the average, lowest and highest of its samples. */
export interface HeartRateDayData {
    date: string;
    source: string;
    sampleCount: number;
    avgBpm: number;
    minBpm: number;
    maxBpm: number;
}

export interface GetHeartRateDayOutput {
    date: string;
    /** How long the day is: 1440, or 1380 / 1500 on the days the clocks change. */
    minutes: number;
    /** `minute`: minutes after local midnight where a five-minute slot starts. */
    slots: { minute: number; bpm: number }[];
    /** Every reading: one value per five seconds from local midnight, null where there is none. */
    detail: (number | null)[] | null;
    avgBpm: number | null;
    minBpm: number | null;
    maxBpm: number | null;
}

/** One local day (midnight to midnight on this device's clock) of heart rate. */
export function getHeartRateDay(date: string): Promise<GetHeartRateDayOutput> {
    const tz = timeZone();
    return fetchFromServer<GetHeartRateDayOutput>(`health/heart-rate/${date}?tz=${encodeURIComponent(tz)}`, "GET");
}

export type SleepStageKind = "Awake" | "Light" | "Deep" | "Rem" | "Asleep";

export interface SleepNightData {
    /** When the sleep started and ended, on the sleeper's clock (ISO with offset). */
    start: string;
    end: string;
    asleepMin: number;
    awakeMin: number | null;
    lightMin: number | null;
    deepMin: number | null;
    remMin: number | null;
    /** The night over time, minutes after `start`; empty when only totals are known. */
    stages: { stage: SleepStageKind; startMin: number; endMin: number }[];
}

export interface GetSleepNightOutput {
    date: string;
    night: SleepNightData | null;
}

/** The main sleep that ended on this morning, with its stages over time. */
export function getSleepNight(date: string): Promise<GetSleepNightOutput> {
    return fetchFromServer<GetSleepNightOutput>(`health/sleep/${date}`, "GET");
}

export interface GetHealthDataOutput {
    activity: DailyActivityData[];
    sleep: SleepSessionData[];
    heart: HeartMetricsData[];
    heartRate: HeartRateDayData[];
}


export type HealthData = GetHealthDataOutput;

/** A day's active minutes from the preferred source that has them; a day without any isn't listed. */
export interface ActiveMinutesDayData {
    /** yyyy-MM-dd */
    date: string;
    source: string;
    /** Moderate and vigorous together. */
    active: number;
    /** The vigorous part; null when the source doesn't split them. */
    vigorous: number | null;
    /** Not part of `active`. */
    light: number | null;
    /** Towards the WHO range: a vigorous minute counts as two. */
    guideline: number;
}

/** How long a day's logs took. */
export interface LoggedMinutesData { date: string; training: number; everyday: number }

export interface GetActiveMinutesOutput { days: ActiveMinutesDayData[]; logged: LoggedMinutesData[] }

export const getActiveMinutes = (from: string, to: string) =>
    fetchFromServer<GetActiveMinutesOutput>(`health/active-minutes?from=${from}&to=${to}`, "GET");

const cache = new Map<string, Promise<HealthData>>();
const fetchedAt = new Map<string, number>();
/** The phone pushes new numbers every morning; a range older than this is asked for again instead of served from memory. */
const MAX_AGE_MS = 60_000;

if (typeof document !== "undefined") {
    // Coming back to the app after the phone synced: forget what we held so the next read is fresh.
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") forgetHealth(); });
}

/** Steps, sleep and heart metrics for a date range (yyyy-MM-dd, inclusive), one source per day. Cached per range. */
export function getHealth(from: string, to: string): Promise<HealthData> {
    const key = `${from}|${to}`;
    let hit = cache.get(key);
    if (hit && Date.now() - (fetchedAt.get(key) ?? 0) > MAX_AGE_MS) hit = undefined;
    if (!hit) {
        hit = remember(fetchFromServer<HealthData>(`health?from=${from}&to=${to}`, "GET")
            .catch(e => { cache.delete(key); throw e; }));
        cache.set(key, hit);
        fetchedAt.set(key, Date.now());
    }
    return hit;
}

export function peekHealth(from: string, to: string): HealthData | undefined {
    return peek(cache.get(`${from}|${to}`) ?? null);
}

/** Drop every cached range after something changed the data (a sync or a disconnect). */
export function forgetHealth(): void {
    cache.clear();
    fetchedAt.clear();
}

// ── Today (#79) ───────────────────────────────────────────────────────────────

/** One signal of readiness (#88): the last 7 days against your own normal range. */
export interface ReadinessSignalData {
    signal: "Hrv" | "RestingHr" | "Sleep";
    source: string | null;
    /** Null while the baseline is building or this week has too few readings. */
    state: "Below" | "Within" | "Above" | null;
    baseline: "NoData" | "Building" | "Provisional" | "Stable";
    /** Days with a reading in the last 60. */
    days: number;
    /** That day's reading (sleep: last night) in ms, bpm or minutes; null when it isn't in yet. */
    latest: number | null;
    weekMean: number | null;
    low: number | null;
    high: number | null;
    reason: string;
    /** When the source changed and the baseline started over. */
    note: string | null;
}

export interface ReadinessData {
    date: string;
    state: "NoData" | "Building" | "Normal" | "Reduced" | "Low";
    baseline: "NoData" | "Building" | "Provisional" | "Stable";
    reasons: string[];
    signals: ReadinessSignalData[];
    /** How much HRV swings from day to day against your normal; a reason of its own, not part of `state`. Null without 14 days of HRV. */
    variation: ReadinessVariationData | null;
}

export interface UnusualNightsData {
    signals: ("RestingHr" | "RespiratoryRate" | "SkinTemperature")[];
}

export interface ReadinessVariationData {
    state: "Below" | "Within" | "Above";
    /** Coefficient of variation of lnRMSSD over the last 7 days, in %. */
    cv: number;
    /** The same on average over the last 60 days. */
    usual: number;
    reason: string;
}

export interface GetReadinessOutput {
    /** Null when Training science, Health data or the Readiness card is switched off. */
    readiness: ReadinessData | null;
    unusualNights: UnusualNightsData | null;
    /** The first of these unusual nights when it's time to ask whether they were sick days; not in an answer kept from before #395. */
    askAboutSickDays?: string | null;
}

/** How recovered you look on a day. Kept on the device, so the Today card opens offline. */
export function getReadiness(date: string): Promise<GetReadinessOutput> {
    return offlineCache.withFallback(`health:readiness:${date}`,
        () => fetchFromServer<GetReadinessOutput>(`health/readiness?date=${date}`, "GET"));
}

/** One day's numbers as they are now: unlike `getHealth` asked again every time, because steps keep counting. */
export function getHealthDay(date: string): Promise<HealthData> {
    return offlineCache.withFallback(`health:day:${date}`,
        () => fetchFromServer<HealthData>(`health?from=${date}&to=${date}`, "GET"));
}

/** Whether to hold back in the session about to start (#89), and why. */
export interface GetSessionReadinessOutput {
    low: boolean;
    reasons: string[];
    /** Today's check-in was already answered. */
    checkedIn: boolean;
}

/** `date`: yyyy-MM-dd, the user's own day. */
export function getSessionReadiness(date: string): Promise<GetSessionReadinessOutput> {
    return fetchFromServer<GetSessionReadinessOutput>(`health/session-readiness?date=${date}`, "GET");
}

/** 1-5 each; a 5 is the worst for fatigue, soreness and stress, the best for sleep quality and mood. */
export interface CheckInAnswers {
    fatigue: number;
    sleepQuality: number;
    soreness: number;
    stress: number;
    mood: number;
}

export interface SaveWellnessCheckInBody extends CheckInAnswers {
    date: string;
}

export async function saveCheckIn(body: SaveWellnessCheckInBody): Promise<void> {
    await fetchFromServer("health/check-in", "PUT", body);
}

export interface SleepRegularity {
    /** Sleep Regularity Index (100 perfectly regular, 0 random) over the last 14 nights. Null when there is none (see `gap`). */
    sri: number | null;
    nights: number;
    nightsNeeded: number;
    gap: "NeedsNights" | "GapInNights" | null;
    /** The person's own mean over the last 60 days. */
    mean60: number | null;
    trend: { date: string; value: number | null }[];
}

export interface SocialJetlag {
    /** Between mid-sleep on free days and on workdays; null with too few nights of either. */
    minutes: number | null;
    /** Minutes after local midnight. */
    workdayMid: number | null;
    freeDayMid: number | null;
    workdayNights: number;
    freeNights: number;
}

export interface SleepTimingData { regularity: SleepRegularity; socialJetlag: SocialJetlag }

export type WatchedMetric = "RestingHr" | "Hrv" | "Sleep" | "RespiratoryRate" | "Steps";

export interface LastingChangeData {
    /** The first day on the new level. */
    since: string;
    /** The average of up to 60 days before, in the metric's own unit (sleep: minutes). */
    before: number;
    after: number;
}

/** The latest day between two dates on which a metric moved to another level and stayed (#397); null without one, or when it's off. */
export const getLastingChange = async (metric: WatchedMetric, from: string, to: string) =>
    (await fetchFromServer<{ change: LastingChangeData | null }>(`health/lasting-change?metric=${metric}&from=${from}&to=${to}`, "GET")).change;

/** How regular sleep is and how far free days drift from workdays (#323); null when Sleep timing or Health data are off. */
export const getSleepTiming = async (today: string) =>
    (await fetchFromServer<{ timing: SleepTimingData | null }>(`health/sleep-timing?today=${today}`, "GET")).timing;
