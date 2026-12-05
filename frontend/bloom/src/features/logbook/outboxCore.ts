import type { OfflineStore } from "../../offline/offlineStore.ts";
import type { CreateLogRequest } from "./api.ts";

/**
 * Changes made while offline wait here until they reach the server (#74).
 *
 * Every new log gets a client-made id when it is saved. The server answers a repeated id with the workout it
 * already created, so replaying an entry whose response got lost (or two replays racing) never duplicates it.
 * Conflicts between devices are not resolved: the last write wins (docs: "Offline logging").
 */

export type OutboxStatus = "pending" | "failed";

export interface OutboxEntry extends CreateLogRequest {
    /** The client id: also the key, and what the session is called in the UI until the server gave it a real id. */
    clientId: string;
    createdAt: number;
    /** `failed`: the server refused it (invalid), so retrying won't help; it stays so the data isn't lost silently. */
    status: OutboxStatus;
    error?: string;
    attempts: number;
}

export type SubmitResult =
    | { status: "synced"; id: string }
    | { status: "queued"; entry: OutboxEntry };

export interface OutboxDeps {
    store: OfflineStore;
    /** Sends one entry; resolves with the server's id for it. */
    send(entry: OutboxEntry): Promise<string>;
    /** Whether a failure is worth retrying later (no connection, server trouble, session ended) rather than final. */
    isTransient(error: unknown): boolean;
    /** False while there is no connection, so saving doesn't even try. */
    canTry?(): boolean;
    now?(): number;
}

const message = (e: unknown) =>
    typeof e === "object" && e !== null && "error" in e && typeof (e as { error: unknown }).error === "string"
        ? (e as { error: string }).error
        : "The server refused this session.";

export function createOutbox(deps: OutboxDeps) {
    const { store, send, isTransient } = deps;
    const now = deps.now ?? Date.now;
    let entries: OutboxEntry[] = [];
    let loaded: Promise<void> | null = null;
    const listeners = new Set<() => void>();
    const syncedListeners = new Set<(entry: OutboxEntry, serverId: string) => void>();
    // Server ids of what was synced during this visit, so `submit` can answer after the entry is gone.
    const syncedIds = new Map<string, string>();

    const emit = () => listeners.forEach(l => l());
    const set = (next: OutboxEntry[]) => { entries = next; emit(); };
    const ensureLoaded = () => loaded ??= store.all<OutboxEntry>("outbox")
        .then(all => { set([...all, ...entries.filter(e => !all.some(a => a.clientId === e.clientId))].sort((a, b) => a.createdAt - b.createdAt)); })
        .catch(() => { loaded = null; });

    async function run(): Promise<void> {
        await ensureLoaded();
        for (const entry of entries.filter(e => e.status === "pending")) {
            let serverId: string;
            try {
                serverId = await send(entry);
            } catch (e) {
                const next: OutboxEntry = isTransient(e)
                    ? { ...entry, attempts: entry.attempts + 1 }
                    : { ...entry, attempts: entry.attempts + 1, status: "failed", error: message(e) };
                await store.put("outbox", entry.clientId, next).catch(() => {});
                set(entries.map(x => x.clientId === entry.clientId ? next : x));
                // No connection (or a struggling server): the rest would fail the same way, and order is kept for the next try.
                if (isTransient(e)) return;
                continue;
            }
            syncedIds.set(entry.clientId, serverId);
            await store.remove("outbox", entry.clientId).catch(() => {});
            set(entries.filter(x => x.clientId !== entry.clientId));
            syncedListeners.forEach(l => l(entry, serverId));
        }
    }

    // One replay at a time; a call that arrives meanwhile waits for it and then runs again (the entry it
    // cares about may have been added after the running one looked), and calls waiting for their turn share one run.
    let tail: Promise<void> = Promise.resolve();
    let waiting: Promise<void> | null = null;
    function flush(): Promise<void> {
        if (waiting) return waiting;
        const p = tail.then(() => { waiting = null; return run(); });
        waiting = p;
        tail = p.catch(() => {});
        return p;
    }

    return {
        /** The current entries; a new array whenever something changed (for useSyncExternalStore). */
        snapshot: (): readonly OutboxEntry[] => entries,
        subscribe(listener: () => void): () => void {
            listeners.add(listener);
            void ensureLoaded();
            return () => { listeners.delete(listener); };
        },
        /** Called once per entry that reached the server, with the id the server gave it. */
        onSynced(listener: (entry: OutboxEntry, serverId: string) => void): () => void {
            syncedListeners.add(listener);
            return () => { syncedListeners.delete(listener); };
        },
        flush,
        /** Loads what an earlier visit left behind. */
        load: ensureLoaded,

        /**
         * Stores a new log on the device first (so nothing is lost if the tab dies mid-request), then tries to
         * send it. Resolves `synced` with the server id, or `queued` when it has to wait for a connection.
         * Rejects (and keeps nothing) when the server refuses it for good, so the user can fix it and save again.
         */
        async submit(request: CreateLogRequest & { clientId: string }): Promise<SubmitResult> {
            await ensureLoaded();
            const entry: OutboxEntry = { ...request, createdAt: now(), status: "pending", attempts: 0 };
            await store.put("outbox", entry.clientId, entry);
            set([...entries, entry]);

            if (deps.canTry?.() !== false) await flush();

            const serverId = syncedIds.get(entry.clientId);
            if (serverId) return { status: "synced", id: serverId };
            const current = entries.find(e => e.clientId === entry.clientId);
            if (current?.status === "failed") {
                await discard(entry.clientId);
                throw { failure: true, error: current.error ?? "The server refused this session." };
            }
            return { status: "queued", entry: current ?? entry };
        },

        discard,
    };

    async function discard(clientId: string): Promise<void> {
        await store.remove("outbox", clientId).catch(() => {});
        set(entries.filter(e => e.clientId !== clientId));
    }
}

