import { fetchFromServer, type ApiError } from "../../assets/js/data/apiClient.ts";
import type { components } from "../../assets/js/data/api.gen.ts";
import { onZonesChanged } from "../zones/api.ts";
import { normalizeStreams, type Streams } from "./activityData.ts";
import {t} from "../../i18n/index.ts";

type StreamsDto = components["schemas"]["GetRouteStreamsOutput"];

const cache = new Map<string, Promise<Streams>>();
// The streams carry the user's zones and the time in each: changing the zones makes every cached activity stale.
onZonesChanged(() => cache.clear());

/** `?exercise=N` for one exercise's route; nothing for the workout's first. */
export const exerciseQuery = (exercise?: number) => (exercise === undefined ? "" : `?exercise=${exercise}`);

/**
 * The processed route of a workout's exercise (columnar streams + stats); without `exercise`, its first route.
 * 404 when it has no usable route. Cached per route.
 */
export function getRouteStreams(workoutId: string, exercise?: number): Promise<Streams> {
    const key = `${workoutId}${exerciseQuery(exercise)}`;
    let hit = cache.get(key);
    if (!hit) {
        hit = fetchFromServer<StreamsDto>(`routes/${encodeURIComponent(workoutId)}/streams${exerciseQuery(exercise)}`, "GET")
            .then(o => ({ ...normalizeStreams(o), exercise }))
            .catch(e => { cache.delete(key); throw e; });
        cache.set(key, hit);
    }
    return hit;
}

/** Fills this activity's heart-rate gaps from the watch, or takes them out again; resolves with the new streams. */
export async function setHeartRateGapFill(workoutId: string, fill: boolean, exercise?: number): Promise<Streams> {
    await fetchFromServer(`routes/${encodeURIComponent(workoutId)}/heart-rate/gap-fill${exerciseQuery(exercise)}`, "PUT", { fill });
    cache.delete(`${workoutId}${exerciseQuery(exercise)}`);
    return getRouteStreams(workoutId, exercise);
}

/** The message for a failed load: a route file the server couldn't read (422) says why. */
export function routeError(e: unknown): string {
    const err = e as ApiError | undefined;
    if (err?.status === 422) return t("Bloom couldn't read this workout's route file. {error}", { error: err.error ?? "" });
    return err?.error ?? t("Couldn't load this activity.");
}

export function isNotFound(e: unknown): boolean {
    return typeof e === "object" && e !== null && (e as ApiError).status === 404;
}
