import { isUnreachable } from "../assets/js/data/apiClient.ts";
import { offlineStore, type OfflineStore } from "./offlineStore.ts";

export interface OfflineCache {
    /**
     * Runs `fetcher`; a good answer is remembered on the device (`forCache` can slim it down first), and when the
     * server can't be reached the last remembered answer is returned instead. Real errors (4xx/5xx) still throw.
     */
    withFallback<T>(key: string, fetcher: () => Promise<T>, forCache?: (value: T) => unknown): Promise<T>;
    /** Forgets everything, e.g. on logout: the next person on this device must not see this user's data. */
    clear(): Promise<void>;
}

export function createOfflineCache(store: OfflineStore): OfflineCache {
    return {
        async withFallback<T>(key: string, fetcher: () => Promise<T>, forCache: (value: T) => unknown = v => v) {
            try {
                const value = await fetcher();
                // Not awaited: remembering is best effort and must not slow the screen down.
                store.put("cache", key, forCache(value)).catch(() => {});
                return value;
            } catch (e) {
                if (isUnreachable(e)) {
                    const cached = await store.get<T>("cache", key).catch(() => undefined);
                    if (cached !== undefined) return cached;
                }
                throw e;
            }
        },
        clear: () => store.clear("cache").catch(() => {}),
    };
}

export const offlineCache = createOfflineCache(offlineStore);
