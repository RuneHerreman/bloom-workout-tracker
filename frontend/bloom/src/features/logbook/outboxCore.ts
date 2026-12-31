import type { OfflineStore } from "../../offline/offlineStore.ts";
import type { CreateLogRequest } from "./api.ts";
import {t} from "../../i18n/index.ts";

/** A POST kept as data, so it survives a refresh and the service worker can replay it (public/sw-sync.js). */
export interface OutboxRequest {
    /** Relative to the API base; `url` is the same, absolute, for the service worker. */
    path: string;
    url: string;
    body: { clientId: string };
}

/**
 * Changes made while offline wait here until they reach the server (#74).
 *
 * Every new log gets a client-made id when it is saved. The server answers a repeated id with the workout it
 * already created, so replaying an entry whose response got lost (or two replays racing) never duplicates it.
 * Conflicts between devices are not resolved: the last write wins (docs: "Offline logging").
 */

export type OutboxStatus = "pending" | "failed";

export type OutboxEntry<R extends OutboxRequest = CreateLogRequest> = R & OutboxMeta;

interface OutboxMeta {
    /** The client id: also the key, and what the session is called in the UI until the server gave it a real id. */
    clientId: string;
    createdAt: number;
    /** `failed`: the server refused it (invalid), so retrying won't help; it stays so the data isn't lost silently. */
    status: OutboxStatus;
    error?: string;
    attempts: number;
    /** Which outbox it belongs to (all share one store); missing on entries saved before there was more than one. */
    kind?: string;
    /** The account that saved it (offline/owner.ts); missing on entries saved before owners existed. */
    owner?: string;
}

export type SubmitResult<R extends OutboxRequest = CreateLogRequest> =
    | { status: "synced"; id: string }
    | { status: "queued"; entry: OutboxEntry<R> };

export interface OutboxDeps<R extends OutboxRequest = CreateLogRequest> {
    store: OfflineStore;
    /** Sends one entry; resolves with the server's id for it. */
    send(entry: OutboxEntry<R>): Promise<string>;
    /** Whether a failure is worth retrying later (no connection, server trouble, session ended) rather than final. */
    isTransient(error: unknown): boolean;
    /** False while there is no connection, so saving doesn't even try. */
    canTry?(): boolean;
    now?(): number;
    /** Which entries in the shared store are this outbox's. Default "log": the workout outbox. */
    kind?: string;
    /** Shown when the server refuses an entry without saying why. */
    refusedMessage?: string;
    /** Who is signed in: only their entries are shown and sent. Without it every entry counts as theirs. */
    owner?: { current(): string | null; owns(owner: string | undefined): boolean };
}

export function createOutbox<R extends OutboxRequest = CreateLogRequest>(deps: OutboxDeps<R>) {
    type Entry = OutboxEntry<R>;
    const { store, send, isTransient } = deps;
    const now = deps.now ?? Date.now;
    const kind = deps.kind ?? "log";
    const refused = deps.refusedMessage ?? t("The server refused this session.");
    const message = (e: unknown) =>
        typeof e === "object" && e !== null && "error" in e && typeof (e as { error: unknown }).error === "string"
            ? (e as { error: string }).error
            : refused;
    const mine = (e: Entry) => (e.kind ?? "log") === kind;
    let entries: Entry[] = [];
    let loaded: Promise<void> | null = null;
    const listeners = new Set<() => void>();
    const syncedListeners = new Set<(entry: Entry, serverId: string) => void>();
    // Server ids of what was synced during this visit, so `submit` can answer after the entry is gone.
    const syncedIds = new Map<string, string>();

    // Someone else's entries stay on the device until they sign in again. One array while nothing changed.
    const isTheirs = (e: Entry) => !deps.owner || deps.owner.owns(e.owner);
    let shown: { of: Entry[]; owner: string | null; list: Entry[] } | null = null;
    const visible = (): Entry[] => {
        const owner = deps.owner?.current() ?? null;
        if (shown?.of !== entries || shown.owner !== owner) shown = { of: entries, owner, list: entries.filter(isTheirs) };
        return shown.list;
    };
    const newEntry = (request: R & { clientId: string }) =>
        ({ ...request, createdAt: now(), status: "pending", attempts: 0, kind, owner: deps.owner?.current() ?? undefined }) as Entry;

    const emit = () => listeners.forEach(l => l());
    const set = (next: Entry[]) => { entries = next; emit(); };
    const ensureLoaded = () => loaded ??= store.all<Entry>("outbox")
        .then(stored => {
            const all = stored.filter(mine);
            set([...all, ...entries.filter(e => !all.some(a => a.clientId === e.clientId))].sort((a, b) => a.createdAt - b.createdAt));
        })
        .catch(() => { loaded = null; });

    async function run(): Promise<void> {
        await ensureLoaded();
        for (const entry of visible().filter(e => e.status === "pending")) {
            // Someone else may have signed in (in another tab) since the last one was sent.
            if (!isTheirs(entry)) return;
            let serverId: string;
            try {
                serverId = await send(entry);
            } catch (e) {
                const next: Entry = isTransient(e)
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
        snapshot: (): readonly Entry[] => visible(),
        subscribe(listener: () => void): () => void {
            listeners.add(listener);
            void ensureLoaded();
            return () => { listeners.delete(listener); };
        },
        /** Called once per entry that reached the server, with the id the server gave it. */
        onSynced(listener: (entry: Entry, serverId: string) => void): () => void {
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
        async submit(request: R & { clientId: string }): Promise<SubmitResult<R>> {
            await ensureLoaded();
            const entry = newEntry(request);
            await store.put("outbox", entry.clientId, entry);
            set([...entries, entry]);

            if (deps.canTry?.() !== false) await flush();

            const serverId = syncedIds.get(entry.clientId);
            if (serverId) return { status: "synced", id: serverId };
            const current = entries.find(e => e.clientId === entry.clientId);
            if (current?.status === "failed") {
                await discard(entry.clientId);
                throw { failure: true, error: current.error ?? refused };
            }
            return { status: "queued", entry: current ?? entry };
        },

        /**
         * Saves the request on the device and returns at once; sending happens in the background (optimistic UI: the
         * caller shows the entry as on its way). A refusal leaves it in the outbox as `failed`, for the screen to offer.
         */
        async enqueue(request: R & { clientId: string }): Promise<Entry> {
            await ensureLoaded();
            const entry = newEntry(request);
            await store.put("outbox", entry.clientId, entry);
            set([...entries, entry]);
            if (deps.canTry?.() !== false) void flush().catch(() => {});
            return entry;
        },

        discard,
    };

    async function discard(clientId: string): Promise<void> {
        await store.remove("outbox", clientId).catch(() => {});
        set(entries.filter(e => e.clientId !== clientId));
    }
}

