import { useEffect, useState } from "react";

interface Loaded<T> { key: string; data?: T; error?: string }

/**
 * Loads `load()` whenever `key` changes and keeps the last result per key, so a range switch shows the skeleton only
 * for data it hasn't seen. `initial` serves data already in a cache without a flash. `keep` shows the last data while
 * a new key loads (a reload after an edit, so the page doesn't jump back to the top).
 */
export function useLoad<T>(key: string | null, load: () => Promise<T>, initial?: () => T | undefined, keep = false) {
    const [state, setState] = useState<Loaded<T>>(() => ({ key: key ?? "", data: key ? initial?.() : undefined }));
    useEffect(() => {
        if (!key) return;
        let live = true;
        load().then(
            data => { if (live) setState({ key, data }); },
            e => { if (live) setState({ key, error: e instanceof Error ? e.message : "Couldn't load this." }); });
        return () => { live = false; };
        // `load` is rebuilt every render; the key says when it means something new.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [key]);
    const current = state.key === key;
    return {
        data: current || keep ? state.data : undefined,
        error: current ? state.error ?? null : null,
        loading: !!key && (!current || (state.data === undefined && !state.error)),
    };
}
