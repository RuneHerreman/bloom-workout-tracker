import { useSyncExternalStore } from "react";
import { API_BASE_URL, fetchFromServer } from "../../assets/js/data/apiClient.ts";
import type { FoodEntryData, LogFoodEntryBody, LogFoodEntryOutput } from "../../assets/js/data/apiTypes.ts";
import { offlineStore } from "../../offline/offlineStore.ts";
import { newId } from "../../utils/id.ts";
import { isTransient, requestBackgroundSync } from "../logbook/outbox.ts";
import { createOutbox, type OutboxEntry, type OutboxRequest, type SubmitResult } from "../logbook/outboxCore.ts";

/**
 * A food entry on its way to the server. Saved on the device first, like a workout (AGENTS.md "Offline logging"):
 * the client id makes a replay harmless, and `preview` is what the day shows until the server has it.
 */
export interface FoodEntryRequest extends OutboxRequest {
    body: LogFoodEntryBody & { clientId: string };
    /** yyyy-MM-dd */
    date: string;
    preview: FoodEntryData;
}

export type PendingFoodEntry = OutboxEntry<FoodEntryRequest>;

export const foodOutbox = createOutbox<FoodEntryRequest>({
    store: offlineStore,
    kind: "food",
    refusedMessage: "The server refused this entry.",
    send: async entry => (await fetchFromServer<LogFoodEntryOutput>(entry.path, "POST", entry.body)).entry.id,
    isTransient,
    canTry: () => navigator.onLine,
});

/**
 * Logs an entry: on the device first, then to the server if it can be reached. `preview` is how it shows on the day
 * meanwhile (the server works out the real numbers the same way).
 */
export async function saveFoodEntry(
    date: string, body: Omit<LogFoodEntryBody, "clientId">, preview: Omit<FoodEntryData, "id" | "clientId">,
): Promise<SubmitResult<FoodEntryRequest>> {
    const clientId = newId();
    const path = `food/days/${date}/entries`;
    const result = await foodOutbox.submit({
        clientId,
        path,
        url: `${API_BASE_URL}${path}`,
        body: { ...body, clientId },
        date,
        preview: { ...preview, id: clientId, clientId },
    });
    if (result.status === "queued") requestBackgroundSync();
    return result;
}

/** Entries saved on this device that the server doesn't have yet. */
export function usePendingFoodEntries(): readonly PendingFoodEntry[] {
    return useSyncExternalStore(foodOutbox.subscribe, foodOutbox.snapshot, foodOutbox.snapshot);
}
