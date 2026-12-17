import { fetchFromServer } from "../../assets/js/data/apiClient.ts";
import type { components } from "../../assets/js/data/api.gen.ts";

export type RoutePolylineData = components["schemas"]["RoutePolylineData"];
export type RoutePolylinesOutput = components["schemas"]["GetRoutePolylinesOutput"];

const cache = new Map<string, Promise<RoutePolylineData[]>>();

/**
 * Simplified tracks of every processed GPS activity between `from` and `to` (yyyy-MM-dd, inclusive),
 * optionally for one sport. The explorer asks once for everything and filters in the browser,
 * so changing a filter never waits on the server.
 */
/** Drops the cached lines after a write to the logs. */
export function forgetRoutePolylines(): void {
    cache.clear();
}

/** `from` null: all of your history. */
export function getRoutePolylines(from: string | null, to: string, sport?: string): Promise<RoutePolylineData[]> {
    const key = `${from}|${to}|${sport ?? ""}`;
    let hit = cache.get(key);
    if (!hit) {
        const query = `${from ? `from=${from}&` : ""}to=${to}${sport ? `&sport=${encodeURIComponent(sport)}` : ""}`;
        hit = fetchFromServer<RoutePolylinesOutput>(`routes/polylines?${query}`, "GET")
            .then(r => r.routes)
            .catch(e => { cache.delete(key); throw e; });
        cache.set(key, hit);
    }
    return hit;
}
