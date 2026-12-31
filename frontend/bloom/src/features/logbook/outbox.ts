import type { SessionTimes } from "./sessionLength.ts";
import { useSyncExternalStore } from "react";
import { isUnreachable, type ApiError } from "../../assets/js/data/apiClient.ts";
import { offlineStore } from "../../offline/offlineStore.ts";
import { deviceOwner } from "../../offline/owner.ts";
import { newId } from "../../utils/id.ts";
import { buildCreateLogRequest, sendCreateLog } from "./api.ts";
import type { LoggedExercise, LoggedWorkout, WorkoutKind } from "./api.ts";
import { createOutbox, type OutboxEntry, type SubmitResult } from "./outboxCore.ts";

export type { OutboxEntry, SubmitResult };

/** Tag the service worker's Background Sync event uses (public/sw-sync.js). */
const SYNC_TAG = "bloom-outbox";

/** Worth retrying later: nothing answered, the server is struggling, or the session needs a new login. */
export function isTransient(e: unknown): boolean {
    if (isUnreachable(e)) return true;
    const status = (e as Partial<ApiError> | null)?.status;
    // No status at all is an answer that wasn't JSON (a proxy's error page): also not the user's fault.
    return status === undefined || status >= 500 || status === 401 || status === 408 || status === 429;
}

export const logOutbox = createOutbox({
    store: offlineStore,
    send: entry => sendCreateLog(entry),
    isTransient,
    canTry: () => navigator.onLine,
    owner: deviceOwner,
});

/** Asks the browser to replay the outbox even if Bloom is closed by then (Chrome and Edge; elsewhere it replays on the next visit). */
export function requestBackgroundSync(): void {
    navigator.serviceWorker?.ready
        .then(registration => (registration as ServiceWorkerRegistration & { sync?: { register(tag: string): Promise<void> } }).sync?.register(SYNC_TAG))
        .catch(() => { /* no Background Sync here: the online event and the next visit do it */ });
}

/** Saves a finished draft: on the device first, then to the server if it can be reached. */
export async function saveNewLog(
    name: string,
    exercises: LoggedExercise[],
    note: string | null,
    loggedAt: string,
    templateId?: string,
    times?: SessionTimes,
    kind?: WorkoutKind,
): Promise<SubmitResult> {
    const request = await buildCreateLogRequest(newId(), name, exercises, note, loggedAt, undefined, templateId, times, kind);
    const result = await logOutbox.submit({ ...request, clientId: request.body.clientId });
    if (result.status === "queued") requestBackgroundSync();
    return result;
}

/** What an entry looks like in the logbook while it waits: id is the client id. GPX tracks show once it synced. */
export function entryToLog(entry: OutboxEntry): LoggedWorkout {
    const { body } = entry;
    return {
        id: entry.clientId,
        userId: "",
        loggedAt: body.loggedAt ?? new Date(entry.createdAt).toISOString(),
        name: body.name,
        note: body.note ?? null,
        sessionRpe: body.sessionRpe ?? null,
        templateId: body.templateId ?? undefined,
        kind: body.kind,
        startedAt: body.startedAt,
        endedAt: body.endedAt,
        exercises: (body.exercises as LoggedExercise[]).map(e => ({ ...e, gpxData: null })),
    };
}

/** Sessions saved on this device that the server doesn't have yet. */
export function useOutboxEntries(): readonly OutboxEntry[] {
    return useSyncExternalStore(logOutbox.subscribe, logOutbox.snapshot, logOutbox.snapshot);
}

const RETRY_MS = 30_000;

/** What startOutboxSync needs from an outbox: the workout one, and any other (food entries) that shares the store. */
interface SyncedOutbox {
    flush(): Promise<void>;
    load(): Promise<void>;
    snapshot(): readonly { status: string }[];
}

/**
 * Replays the outboxes now and whenever there's a reason to: the connection came back, the app is shown again,
 * the service worker's Background Sync fired, and every 30 s while something is waiting. Returns a cleanup.
 */
export function startOutboxSync(others: readonly SyncedOutbox[] = []): () => void {
    const all: readonly SyncedOutbox[] = [logOutbox, ...others];
    const flush = () => { all.forEach(o => { void o.flush(); }); };
    const onVisible = () => { if (document.visibilityState === "visible") flush(); };
    const onWorkerMessage = (e: MessageEvent) => { if (e.data?.type === "bloom-flush") flush(); };
    const timer = window.setInterval(() => {
        all.forEach(o => { if (o.snapshot().some(e => e.status === "pending")) void o.flush(); });
    }, RETRY_MS);

    void Promise.all(all.map(o => o.load())).then(flush);
    window.addEventListener("online", flush);
    document.addEventListener("visibilitychange", onVisible);
    navigator.serviceWorker?.addEventListener("message", onWorkerMessage);
    return () => {
        window.clearInterval(timer);
        window.removeEventListener("online", flush);
        document.removeEventListener("visibilitychange", onVisible);
        navigator.serviceWorker?.removeEventListener("message", onWorkerMessage);
    };
}
