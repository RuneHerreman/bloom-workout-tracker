import { useSyncExternalStore } from "react";
import { API_BASE_URL, fetchFromServer } from "../../assets/js/data/apiClient.ts";
import type { CopyFoodEntriesBody, FoodEntryData, LogFoodEntryBody, LogSavedMealBody } from "./types.ts";
import { offlineStore } from "../../offline/offlineStore.ts";
import { newId } from "../../utils/id.ts";
import { isTransient, requestBackgroundSync } from "../logbook/outbox.ts";
import { createOutbox, type OutboxEntry, type OutboxRequest, type SubmitResult } from "../logbook/outboxCore.ts";

/**
 * Food on its way to the server: one entry, a copied meal or day, or a saved meal. Saved on the device first, like a
 * workout (AGENTS.md "Offline logging"): the client id makes a replay harmless, and the previews are what the day
 * shows until the server has it.
 */
export interface FoodEntryRequest extends OutboxRequest {
    body: (LogFoodEntryBody | CopyFoodEntriesBody | LogSavedMealBody) & { clientId: string };
    /** yyyy-MM-dd: the day it goes on. */
    date: string;
    /** One entry (what was saved before copying and saved meals existed). */
    preview?: FoodEntryData;
    /** Several entries, ids from {@link itemClientId}. */
    previews?: FoodEntryData[];
}

export type PendingFoodEntry = OutboxEntry<FoodEntryRequest>;

/** What a request shows on the day while it waits. */
export const previewsOf = (r: Pick<FoodEntryRequest, "preview" | "previews">): FoodEntryData[] =>
    r.previews ?? (r.preview ? [r.preview] : []);

export const foodOutbox = createOutbox<FoodEntryRequest>({
    store: offlineStore,
    kind: "food",
    refusedMessage: "The server refused this entry.",
    send: async entry => {
        const out = await fetchFromServer<{ entry?: FoodEntryData }>(entry.path, "POST", entry.body);
        return out.entry?.id ?? entry.clientId;
    },
    isTransient,
    canTry: () => navigator.onLine,
});

/**
 * The client id of the `index`th entry one request logs: the request's id with its last four hex digits XOR
 * (index + 1). The server works it out the same way (FoodLogging.ItemClientId), so the day can tell which entries
 * it already has.
 */
export function itemClientId(group: string, index: number): string {
    const last = (parseInt(group.slice(-4), 16) ^ (index + 1)).toString(16).padStart(4, "0");
    return group.slice(0, -4) + last;
}

/**
 * Logs an entry without waiting for the server: saved on the device, shown on the day at once, sent in the background
 * (the day reloads when it lands, and keeps it as "Couldn't sync" if the server refuses it).
 */
export async function queueFoodEntry(date: string, body: Omit<LogFoodEntryBody, "clientId">, preview: Preview): Promise<void> {
    const clientId = newId();
    const path = `food/days/${date}/entries`;
    await foodOutbox.enqueue({
        clientId, path, url: `${API_BASE_URL}${path}`, body: { ...body, clientId }, date,
        previews: [{ ...preview, id: clientId, clientId }],
    });
    if (!navigator.onLine) requestBackgroundSync();
}

async function submit(path: string, date: string, body: object, previews: (clientId: string) => FoodEntryData[]) {
    const clientId = newId();
    const result = await foodOutbox.submit({
        clientId,
        path,
        url: `${API_BASE_URL}${path}`,
        body: { ...body, clientId } as FoodEntryRequest["body"],
        date,
        previews: previews(clientId),
    });
    if (result.status === "queued") requestBackgroundSync();
    return result;
}

type Preview = Omit<FoodEntryData, "id" | "clientId">;

const asPreviews = (group: string, items: readonly Preview[]) =>
    items.map((p, i) => { const id = itemClientId(group, i); return { ...p, id, clientId: id }; });

/**
 * Copies entries of `fromDate` to `toDate`, through the outbox: `entries` in the day's order, `all` when they are the
 * whole day (then the server copies whatever the day holds).
 */
export function copyFoodEntries(
    fromDate: string, toDate: string, entries: readonly FoodEntryData[], all: boolean,
): Promise<SubmitResult<FoodEntryRequest>> {
    return submit(`food/days/${toDate}/copy`, toDate, { fromDate, entryIds: all ? null : entries.map(e => e.id) },
        id => asPreviews(id, entries));
}

/** Logs every item of a saved meal on `date`, through the outbox. */
export function logSavedMeal(
    date: string, savedMealId: string, items: readonly Omit<Preview, "per100G" | "loggedAt">[], loggedAt?: string,
): Promise<SubmitResult<FoodEntryRequest>> {
    const at = loggedAt ?? new Date().toISOString();
    return submit(`food/days/${date}/saved-meal`, date, { savedMealId, loggedAt: at },
        id => asPreviews(id, items.map(i => ({ ...i, per100G: null, loggedAt: at }))));
}

/** Entries saved on this device that the server doesn't have yet. */
export function usePendingFoodEntries(): readonly PendingFoodEntry[] {
    return useSyncExternalStore(foodOutbox.subscribe, foodOutbox.snapshot, foodOutbox.snapshot);
}
