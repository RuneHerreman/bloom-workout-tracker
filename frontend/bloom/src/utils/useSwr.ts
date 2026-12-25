import { useEffect, useState } from "react";
import type { SwrCache } from "./swrCache.ts";

const MAX_TRIES = 3;

/**
 * Shows the cache's answer for this user at once and fetches a fresh one behind it. `loading` is true only while there
 * is nothing to show. An answer that was fetched before a write is thrown away and fetched again.
 * `refetchOn` lists what else should trigger a fetch (the settings a section depends on).
 */
export function useSwr<T>(cache: SwrCache<T>, userId: string | undefined, load: () => Promise<T>, refetchOn: readonly unknown[] = []) {
    const [data, setData] = useState<T | undefined>(() => (userId ? cache.read(userId) : undefined));
    const [failed, setFailed] = useState(false);
    const [tries, setTries] = useState(0);

    useEffect(() => {
        if (!userId) return;
        let live = true;
        setData(prev => prev ?? cache.read(userId));
        const attempt = async (left: number): Promise<void> => {
            const token = cache.begin();
            try {
                const fresh = await load();
                if (!live) return;
                if (!cache.isCurrent(token) && left > 1) return attempt(left - 1);
                cache.write(userId, fresh, token);
                setData(fresh);
                setFailed(false);
            } catch {
                if (live) setFailed(true);
            }
        };
        void attempt(MAX_TRIES);
        return () => { live = false; };
        // `load` is rebuilt every render; `refetchOn` says when it means something new.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [cache, userId, tries, ...refetchOn]);

    return { data, loading: data === undefined && !failed, failed, retry: () => { setFailed(false); setTries(n => n + 1); } };
}
