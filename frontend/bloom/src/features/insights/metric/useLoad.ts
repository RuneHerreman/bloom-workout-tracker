import { useEffect, useState, useSyncExternalStore } from "react";
import { onSwrInvalidated } from "../../../utils/swrCache.ts";
import {t} from "../../../i18n/index.ts";

/** Every answer this session by key, so going back to a range already seen (1W, 1M, 1W) never asks again. Any write empties it. */
const seen = new Map<string, unknown>();
/** Requests still on their way by key: a preload and the page that opens meanwhile share one. */
const pending = new Map<string, Promise<unknown>>();
let generation = 0;
onSwrInvalidated(() => { seen.clear(); pending.clear(); generation++; });

function fetchOnce<T>(key: string, load: () => Promise<T>): Promise<T> {
    const running = pending.get(key);
    if (running) return running as Promise<T>;
    const started = generation;
    const request = load().then(data => {
        // Asked before a write: fine to show to whoever waits for it, not to keep.
        if (started === generation) seen.set(key, data);
        return data;
    }).finally(() => { if (pending.get(key) === request) pending.delete(key); });
    pending.set(key, request);
    return request;
}

/** Loads something a page is about to need, under the key its `useLoad` uses. A failure is left for the page to report. */
export async function preload(what: { key: string; load: () => Promise<unknown> } | null): Promise<void> {
    if (what && !seen.has(what.key)) await fetchOnce(what.key, what.load).catch(() => {});
}

/** "Try again" on a page whose loads failed: every one of them asks again; what did load stays. */
let attempt = 0;
const waiting = new Set<() => void>();
export function retryLoads() { attempt++; waiting.forEach(f => f()); }
const onRetry = (f: () => void) => { waiting.add(f); return () => { waiting.delete(f); }; };

interface Loaded<T> { key: string; data?: T; error?: string }

/**
 * Loads `load()` whenever `key` changes and keeps the last result per key, so a range switch shows the skeleton only
 * for data it hasn't seen (answers are kept for the session, until the user writes something). `initial` serves data already in a cache without a flash. `keep` shows the last data while
 * a new key loads (a reload after an edit, so the page doesn't jump back to the top).
 */
export function useLoad<T>(key: string | null, load: () => Promise<T>, initial?: () => T | undefined, keep = false) {
    const [state, setState] = useState<Loaded<T>>(() => ({ key: key ?? "", data: key ? initial?.() : undefined }));
    const tries = useSyncExternalStore(onRetry, () => attempt);
    useEffect(() => {
        if (!key || seen.has(key)) return;
        let live = true;
        setState(prev => (prev.error ? { ...prev, key: "", error: undefined } : prev));
        fetchOnce(key, load).then(
            data => { if (live) setState({ key, data }); },
            e => { if (live) setState({ key, error: e instanceof Error ? e.message : t("Couldn't load this.") }); });
        return () => { live = false; };
        // `load` is rebuilt every render; the key says when it means something new.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [key, tries]);
    const current = state.key === key;
    const known = key != null && seen.has(key);
    const memo = known ? (seen.get(key) as T) : undefined;
    // Kept here too: a write empties `seen`, and what is on screen has to outlive that.
    if (known && (!current || state.data !== memo)) setState({ key, data: memo });
    return {
        data: known ? memo : current || keep ? state.data : undefined,
        error: current && !known ? state.error ?? null : null,
        loading: !!key && !known && (!current || (state.data === undefined && !state.error)),
    };
}
