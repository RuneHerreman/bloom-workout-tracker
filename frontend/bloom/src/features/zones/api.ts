import { fetchFromServer } from "../../assets/js/data/apiClient.ts";
import type { components } from "../../assets/js/data/api.gen.ts";
import { normalizeZones, type HeartRateZones, type ZoneMethod } from "./zones.ts";

export interface ZonesState {
    zones: HeartRateZones | null;
    /** What the user's data suggests for prefilling: highest activity heart rate, typical resting heart rate. */
    suggestion: { maxHr: number | null; restingHr: number | null };
}

export interface ZonesInput {
    method: ZoneMethod;
    maxHr: number | null;
    restingHr: number | null;
    lthr: number | null;
    /** Hand-edited bounds; null lets the server calculate them from the method. */
    upperBounds: number[] | null;
}

const numOrNull = (v: number | string | null | undefined) => (v == null ? null : Number(v));

export async function getZones(): Promise<ZonesState> {
    const o = await fetchFromServer<components["schemas"]["GetHeartRateZonesOutput"]>("users/me/heart-rate-zones", "GET");
    return {
        zones: normalizeZones(o.zones),
        suggestion: { maxHr: numOrNull(o.suggestion.maxHr), restingHr: numOrNull(o.suggestion.restingHr) },
    };
}

/** Saves the zones; activities are recounted on the server in the background. Returns the zones as saved. */
export async function saveZones(input: ZonesInput): Promise<HeartRateZones> {
    const o = await fetchFromServer<components["schemas"]["UpdateHeartRateZonesOutput"]>("users/me/heart-rate-zones", "PUT", input);
    announce();
    return normalizeZones(o.zones)!;
}

export async function clearZones(): Promise<void> {
    await fetchFromServer<void>("users/me/heart-rate-zones", "DELETE");
    announce();
}

const changeListeners = new Set<() => void>();

/** Called after the zones were saved or removed, so cached per-activity numbers can be dropped. Returns an unsubscribe. */
export function onZonesChanged(listener: () => void): () => void {
    changeListeners.add(listener);
    return () => { changeListeners.delete(listener); };
}

const announce = () => changeListeners.forEach(l => l());
