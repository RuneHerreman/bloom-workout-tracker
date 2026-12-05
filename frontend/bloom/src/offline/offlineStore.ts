/**
 * Bloom's on-device storage (IndexedDB), for what has to outlive a refresh while there is no connection:
 *   - `outbox`: changes made offline, waiting to be sent (see features/logbook/outbox.ts)
 *   - `cache`:  the last server answers the logbook needs offline (exercises, templates, past logs, ...)
 *
 * Behind a small interface so the logic on top (outbox, cache) is unit tested with the in-memory store.
 */

export type StoreArea = "outbox" | "cache";

export interface OfflineStore {
    get<T>(area: StoreArea, key: string): Promise<T | undefined>;
    put(area: StoreArea, key: string, value: unknown): Promise<void>;
    remove(area: StoreArea, key: string): Promise<void>;
    all<T>(area: StoreArea): Promise<T[]>;
    clear(area: StoreArea): Promise<void>;
}

/** Name and store names are also used by public/sw-sync.js (the service worker's Background Sync replay). */
export const DB_NAME = "bloom-offline";
const AREAS: StoreArea[] = ["outbox", "cache"];

export function createMemoryStore(): OfflineStore {
    const areas: Record<StoreArea, Map<string, unknown>> = { outbox: new Map(), cache: new Map() };
    // Structured clone, like IndexedDB: callers can't change stored values by mutating what they passed in or got back.
    const copy = <T>(v: T): T => structuredClone(v);
    return {
        get: async <T,>(area: StoreArea, key: string) => {
            const v = areas[area].get(key);
            return v === undefined ? undefined : copy(v as T);
        },
        put: async (area, key, value) => { areas[area].set(key, copy(value)); },
        remove: async (area, key) => { areas[area].delete(key); },
        all: async <T,>(area: StoreArea) => [...areas[area].values()].map(v => copy(v as T)),
        clear: async area => { areas[area].clear(); },
    };
}

function request<T>(req: IDBRequest<T>): Promise<T> {
    return new Promise((resolve, reject) => {
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
    });
}

function createIdbStore(): OfflineStore {
    let opened: Promise<IDBDatabase> | null = null;
    const open = () => opened ??= new Promise<IDBDatabase>((resolve, reject) => {
        const req = indexedDB.open(DB_NAME, 1);
        req.onupgradeneeded = () => { AREAS.forEach(a => req.result.createObjectStore(a)); };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => { opened = null; reject(req.error); };
    });
    const store = async (area: StoreArea, mode: IDBTransactionMode) => (await open()).transaction(area, mode).objectStore(area);

    return {
        get: async <T,>(area: StoreArea, key: string) => request<T | undefined>((await store(area, "readonly")).get(key)),
        put: async (area, key, value) => { await request((await store(area, "readwrite")).put(value, key)); },
        remove: async (area, key) => { await request((await store(area, "readwrite")).delete(key)); },
        all: async <T,>(area: StoreArea) => request<T[]>((await store(area, "readonly")).getAll()),
        clear: async area => { await request((await store(area, "readwrite")).clear()); },
    };
}

/** IndexedDB, or (private modes, blocked storage) memory for this visit: the app keeps working, it just can't survive a refresh. */
function createDefaultStore(): OfflineStore {
    const memory = createMemoryStore();
    const idb = typeof indexedDB === "undefined" ? null : createIdbStore();
    let useMemory = idb === null;
    const run = async <T,>(op: (s: OfflineStore) => Promise<T>): Promise<T> => {
        if (!useMemory && idb) {
            try { return await op(idb); } catch { useMemory = true; }
        }
        return op(memory);
    };
    return {
        get: (area, key) => run(s => s.get(area, key)),
        put: (area, key, value) => run(s => s.put(area, key, value)),
        remove: (area, key) => run(s => s.remove(area, key)),
        all: area => run(s => s.all(area)),
        clear: area => run(s => s.clear(area)),
    };
}

export const offlineStore: OfflineStore = createDefaultStore();
