import { useEffect, useState } from "react";
import { onSwrInvalidated } from "../../../utils/swrCache.ts";

/** Every answer this session by key, so going back to a range already seen (1W, 1M, 1W) never asks again. Any write empties it. */
const seen = new Map<string, unknown>();
onSwrInvalidated(() => seen.clear());

interface Loaded<T> { key: string; data?: T; error?: string }

/**
 * Loads `load()` whenever `key` changes and keeps the last result per key, so a range switch shows the skeleton only
 * for data it hasn't seen (answers are kept for the session, until the user writes something). `initial` serves data already in a cache without a flash. `keep` shows the last data while
 * a new key loads (a reload after an edit, so the page doesn't jump back to the top).
 */
export function useLoad<T>(key: string | null, load: () => Promise<T>, initial?: () => T | undefined, keep = false) {
    const [state, setState] = useState<Loaded<T>>(() => ({ key: key ?? "", data: key ? initial?.() : undefined }));
    useEffect(() => {
        if (!key || seen.has(key)) return;
        let live = true;
        load().then(
            data => { seen.set(key, data); if (live) setState({ key, data }); },
            e => { if (live) setState({ key, error: e instanceof Error ? e.message : "Couldn't load this." }); });
        return () => { live = false; };
        // `load` is rebuilt every render; the key says when it means something new.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [key]);
    const current = state.key === key;
    const known = key != null && seen.has(key);
    const memo = known ? (seen.get(key) as T) : undefined;
    return {
        data: known ? memo : current || keep ? state.data : undefined,
        error: current && !known ? state.error ?? null : null,
        loading: !!key && !known && (!current || (state.data === undefined && !state.error)),
    };
}
