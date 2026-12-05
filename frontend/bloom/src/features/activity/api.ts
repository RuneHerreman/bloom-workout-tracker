import { fetchFromServer, type ApiError } from "../../assets/js/data/apiClient.ts";
import type { components } from "../../assets/js/data/api.gen.ts";
import { onZonesChanged } from "../zones/api.ts";
import { normalizeStreams, type Streams } from "./activityData.ts";

type StreamsDto = components["schemas"]["GetRouteStreamsOutput"];

const cache = new Map<string, Promise<Streams>>();
// The streams carry the user's zones and the time in each: changing the zones makes every cached activity stale.
onZonesChanged(() => cache.clear());

/** The processed route of a workout (columnar streams + stats). 404 when it has no usable route. Cached per workout. */
export function getRouteStreams(workoutId: string): Promise<Streams> {
    let hit = cache.get(workoutId);
    if (!hit) {
        hit = fetchFromServer<StreamsDto>(`routes/${encodeURIComponent(workoutId)}/streams`, "GET")
            .then(normalizeStreams)
            .catch(e => { cache.delete(workoutId); throw e; });
        cache.set(workoutId, hit);
    }
    return hit;
}

export function isNotFound(e: unknown): boolean {
    return typeof e === "object" && e !== null && (e as ApiError).status === 404;
}
