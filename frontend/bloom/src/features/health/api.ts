import { fetchFromServer, remember, peek } from "../../assets/js/data/apiClient.ts";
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
    /** `minute`: minutes after 00:00 UTC where a five-minute slot starts. */
    slots: { minute: number; bpm: number }[];
}

export function getHeartRateDay(date: string): Promise<GetHeartRateDayOutput> {
    return fetchFromServer<GetHeartRateDayOutput>(`health/heart-rate/${date}`, "GET");
}

export interface GetHealthDataOutput {
    activity: DailyActivityData[];
    sleep: SleepSessionData[];
    heart: HeartMetricsData[];
    heartRate: HeartRateDayData[];
}


export type HealthData = GetHealthDataOutput;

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
}

export interface GetReadinessOutput {
    /** Null when Training science, Health data or the Readiness card is switched off. */
    readiness: ReadinessData | null;
}

/** How recovered you look on a day. Kept on the device, so the Today card opens offline. */
export async function getReadiness(date: string): Promise<ReadinessData | null> {
    const out = await offlineCache.withFallback(`health:readiness:${date}`,
        () => fetchFromServer<GetReadinessOutput>(`health/readiness?date=${date}`, "GET"));
    return out.readiness;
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
