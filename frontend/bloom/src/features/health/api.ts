import { fetchFromServer, remember, peek } from "../../assets/js/data/apiClient.ts";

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
}

export interface HeartMetricsData {
    date: string;
    source: string;
    restingHr: number | null;
    hrvRmssdMs: number | null;
    spO2Pct: number | null;
    respiratoryRate: number | null;
    skinTempDeltaC: number | null;
}

export interface GetHealthDataOutput {
    activity: DailyActivityData[];
    sleep: SleepSessionData[];
    heart: HeartMetricsData[];
}


export type HealthData = GetHealthDataOutput;

const cache = new Map<string, Promise<HealthData>>();

/** Steps, sleep and heart metrics for a date range (yyyy-MM-dd, inclusive), one source per day. Cached per range. */
export function getHealth(from: string, to: string): Promise<HealthData> {
    const key = `${from}|${to}`;
    let hit = cache.get(key);
    if (!hit) {
        hit = remember(fetchFromServer<HealthData>(`health?from=${from}&to=${to}`, "GET")
            .catch(e => { cache.delete(key); throw e; }));
        cache.set(key, hit);
    }
    return hit;
}

export function peekHealth(from: string, to: string): HealthData | undefined {
    return peek(cache.get(`${from}|${to}`) ?? null);
}

/** Drop every cached range after something changed the data (a sync or a disconnect). */
export function forgetHealth(): void {
    cache.clear();
}
