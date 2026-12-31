import { useSyncExternalStore } from "react";
import { API_BASE_URL, fetchFromServer } from "../../assets/js/data/apiClient.ts";
import type { CopyFoodEntriesBody, FoodEntryData, LogFoodEntriesBody, LogFoodEntryBody, LogSavedMealBody } from "./types.ts";
import { offlineStore } from "../../offline/offlineStore.ts";
import { deviceOwner } from "../../offline/owner.ts";
import { newId } from "../../utils/id.ts";
import { isTransient, requestBackgroundSync } from "../logbook/outbox.ts";
import { createOutbox, type OutboxEntry, type OutboxRequest, type SubmitResult } from "../logbook/outboxCore.ts";
import {t} from "../../i18n/index.ts";

/**
 * Food on its way to the server: one entry, a copied meal or day, or a saved meal. Saved on the device first, like a
 * workout (AGENTS.md "Offline logging"): the client id makes a replay harmless, and the previews are what the day
 * shows until the server has it.
 */
export interface FoodEntryRequest extends OutboxRequest {
    body: (LogFoodEntryBody | LogFoodEntriesBody | CopyFoodEntriesBody | LogSavedMealBody) & { clientId: string };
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
    refusedMessage: t("The server refused this entry."),
    send: async entry => {
        const out = await fetchFromServer<{ entry?: FoodEntryData }>(entry.path, "POST", entry.body);
        return out.entry?.id ?? entry.clientId;
    },
    isTransient,
    canTry: () => navigator.onLine,
    owner: deviceOwner,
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
export async function queueFoodEntry(date: string, body: Omit<LogFoodEntryBody, "clientId">, preview: Preview): Promise<string> {
    const clientId = newId();
    const path = `food/days/${date}/entries`;
    await foodOutbox.enqueue({
        clientId, path, url: `${API_BASE_URL}${path}`, body: { ...body, clientId }, date,
        previews: [{ ...preview, id: clientId, clientId }],
    });
    if (!navigator.onLine) requestBackgroundSync();
    return clientId;
}

/** What a submit sent, plus the client ids its entries get (so an undo can find them). */
type Submitted = SubmitResult<FoodEntryRequest> & { clientIds: string[] };

async function submit(path: string, date: string, body: object, previews: (clientId: string) => FoodEntryData[]): Promise<Submitted> {
    const clientId = newId();
    const shown = previews(clientId);
    const result = await foodOutbox.submit({
        clientId,
        path,
        url: `${API_BASE_URL}${path}`,
        body: { ...body, clientId } as FoodEntryRequest["body"],
        date,
        previews: shown,
    });
    if (result.status === "queued") requestBackgroundSync();
    return { ...result, clientIds: shown.map(p => p.clientId ?? p.id) };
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
): Promise<Submitted> {
    return submit(`food/days/${toDate}/copy`, toDate, { fromDate, entryIds: all ? null : entries.map(e => e.id) },
        id => asPreviews(id, entries));
}

/**
 * Saves one request on the device and returns at once (optimistic): its entries show on the day straight away, the
 * server gets them in one go in the background, and a refusal takes them all off again (FoodPage).
 */
async function queue(path: string, date: string, body: object, previews: (clientId: string) => FoodEntryData[]): Promise<string[]> {
    const clientId = newId();
    const shown = previews(clientId);
    await foodOutbox.enqueue({ clientId, path, url: `${API_BASE_URL}${path}`, body: { ...body, clientId } as FoodEntryRequest["body"], date, previews: shown });
    if (!navigator.onLine) requestBackgroundSync();
    return shown.map(p => p.clientId ?? p.id);
}

/** Logs every item of a saved meal on `date`, optimistically. Resolves with the entries' client ids. */
export function logSavedMeal(
    date: string, savedMealId: string, items: readonly Omit<Preview, "per100G" | "loggedAt">[], loggedAt?: string,
): Promise<string[]> {
    const at = loggedAt ?? new Date().toISOString();
    return queue(`food/days/${date}/saved-meal`, date, { savedMealId, loggedAt: at },
        id => asPreviews(id, items.map(i => ({ ...i, per100G: null, loggedAt: at }))));
}

/** Logs a whole plate on `date` as one request, optimistically: all of it lands, or none. Resolves with the client ids. */
export function logPlateItems(
    date: string, items: readonly { body: Omit<LogFoodEntryBody, "clientId" | "loggedAt">; preview: Omit<Preview, "loggedAt"> }[], loggedAt: string,
): Promise<string[]> {
    return queue(`food/days/${date}/entries/batch`, date, { items: items.map(i => i.body), loggedAt },
        id => asPreviews(id, items.map(i => ({ ...i.preview, loggedAt }))));
}

/** Entries saved on this device that the server doesn't have yet. */
export function usePendingFoodEntries(): readonly PendingFoodEntry[] {
    return useSyncExternalStore(foodOutbox.subscribe, foodOutbox.snapshot, foodOutbox.snapshot);
}
