// Stale-while-revalidate for pages that are mostly numbers: keep the last answer per user (in memory and in
// sessionStorage), show it at once on the next visit, fetch a fresh one in the background. Any write drops every cache
// (`invalidateSwr`), so a page never shows data from before the user's own change as if it were current.
// An answer another build stored counts as none: the API may have gained a field since, and a page that reads it would
// crash before its fresh answer arrives.

export interface SwrStorage {
    getItem(key: string): string | null;
    setItem(key: string, value: string): void;
    removeItem(key: string): void;
    readonly length: number;
    key(index: number): string | null;
}

export interface SwrCache<T> {
    /** The last answer for this user, if there is one. */
    read(userId: string): T | undefined;
    /** Starts a fetch: pass the token to `write`, which ignores it when something was invalidated in between. */
    begin(): number;
    /** Whether `token` still belongs to the current data: false once a write has invalidated the cache. */
    isCurrent(token: number): boolean;
    /** Stores an answer. Returns false (and stores nothing) when the cache was invalidated since `begin`. */
    write(userId: string, value: T, token: number): boolean;
    /** Forgets every user's answer. */
    clear(): void;
}

const PREFIX = "bloom.swr.";
const registry = new Set<SwrCache<never>>();
const listeners = new Set<() => void>();

function defaultStorage(): SwrStorage | null {
    try { return typeof sessionStorage === "undefined" ? null : sessionStorage; } catch { return null; }
}

/** Kept across app launches (cleared on logout): for a page that should open on its last numbers, not on a skeleton. */
export function lastingStorage(): SwrStorage | null {
    try { return typeof localStorage === "undefined" ? null : localStorage; } catch { return null; }
}

/** `name` is the cache's id in storage; `storage: null` keeps it in memory only. */
export function createSwrCache<T>(name: string, storage: SwrStorage | null = defaultStorage(), build: string = __BUILD_ID__): SwrCache<T> {
    const memory = new Map<string, T>();
    let generation = 0;
    const key = (userId: string) => `${PREFIX}${name}.${userId}`;

    const cache: SwrCache<T> = {
        read(userId) {
            if (memory.has(userId)) return memory.get(userId);
            try {
                const raw = storage?.getItem(key(userId));
                if (raw == null) return undefined;
                const { v, build: from } = JSON.parse(raw) as { v: T; build?: string };
                if (from !== build) return undefined;
                memory.set(userId, v);
                return v;
            } catch { return undefined; }
        },
        begin: () => generation,
        isCurrent: token => token === generation,
        write(userId, value, token) {
            if (token !== generation) return false;
            memory.set(userId, value);
            try { storage?.setItem(key(userId), JSON.stringify({ v: value, build })); } catch { /* full or blocked: memory is enough */ }
            return true;
        },
        clear() {
            generation++;
            memory.clear();
            if (!storage) return;
            try {
                const own = `${PREFIX}${name}.`;
                const keys = Array.from({ length: storage.length }, (_, i) => storage.key(i)).filter((k): k is string => k != null && k.startsWith(own));
                keys.forEach(k => storage.removeItem(k));
            } catch { /* nothing to clean */ }
        },
    };
    registry.add(cache as SwrCache<never>);
    return cache;
}

/** Drops every cache: call after anything the user wrote, which may feed a cached page. */
export function invalidateSwr(): void {
    registry.forEach(c => c.clear());
    listeners.forEach(l => l());
}

/** Runs `listener` whenever `invalidateSwr` is called (for in-memory memos that aren't a SwrCache). */
export function onSwrInvalidated(listener: () => void): void {
    listeners.add(listener);
}
