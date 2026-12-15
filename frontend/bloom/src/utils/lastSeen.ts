// Small facts about the last visit (the settings, who is signed in, which cards had data, how tall a card was), so the
// first frame already has the layout it ends up with. Never numbers to show as if they were current: those live in the
// SWR caches. Kept per device, forgotten on login and logout.

import { lastingStorage, type SwrStorage } from "./swrCache.ts";

const PREFIX = "bloom.last.";

export function readLast<T>(name: string, storage: SwrStorage | null = lastingStorage()): T | undefined {
    try {
        const raw = storage?.getItem(PREFIX + name);
        return raw == null ? undefined : (JSON.parse(raw) as T);
    } catch { return undefined; }
}

export function writeLast(name: string, value: unknown, storage: SwrStorage | null = lastingStorage()): void {
    try {
        const raw = JSON.stringify(value);
        if (storage && storage.getItem(PREFIX + name) !== raw) storage.setItem(PREFIX + name, raw);
    } catch { /* full or blocked: the next visit starts from the defaults */ }
}

export function forgetLast(storage: SwrStorage | null = lastingStorage()): void {
    try {
        if (!storage) return;
        Array.from({ length: storage.length }, (_, i) => storage.key(i))
            .filter((k): k is string => k != null && k.startsWith(PREFIX))
            .forEach(k => storage.removeItem(k));
    } catch { /* nothing to forget */ }
}
