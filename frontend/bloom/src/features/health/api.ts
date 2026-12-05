import { fetchFromServer, remember, peek } from "../../assets/js/data/apiClient.ts";
import type { GetHealthDataOutput } from "../../assets/js/data/apiTypes.ts";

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
