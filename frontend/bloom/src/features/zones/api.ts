import { fetchFromServer } from "../../assets/js/data/apiClient.ts";
import type { components } from "../../assets/js/data/api.gen.ts";
import { normalizeZones, type HeartRateZones, type ZoneMethod } from "./zones.ts";

/** The zones Bloom works out by itself, and where the figures came from. */
export interface AutomaticZones {
    maxHr: number;
    /** "Activities": a peak two activities reached, on `maxHrOn`; "Age": estimated from age; "Unknown": no date of birth either, so a typical one. */
    maxHrSource: "Activities" | "Age" | "Unknown";
    maxHrOn: string | null;
    /** Typical resting heart rate of the last 60 days; null when unknown (zones then use % of max). */
    restingHr: number | null;
    upperBounds: number[];
}

export interface ZonesState {
    /** The zones in use; null only until automatic zones are first worked out. */
    zones: HeartRateZones | null;
    automatic: AutomaticZones;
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
    const a = o.automatic;
    return {
        zones: normalizeZones(o.zones),
        automatic: {
            maxHr: Number(a.maxHr),
            maxHrSource: a.maxHrSource,
            maxHrOn: a.maxHrOn ?? null,
            restingHr: numOrNull(a.restingHr),
            upperBounds: a.upperBounds.map(Number),
        },
    };
}

/** Saves the zones (Automatic: the server works the figures out); activities are recounted in the background. */
export async function saveZones(input: ZonesInput): Promise<HeartRateZones> {
    const o = await fetchFromServer<components["schemas"]["UpdateHeartRateZonesOutput"]>("users/me/heart-rate-zones", "PUT", input);
    announce();
    return normalizeZones(o.zones)!;
}

const changeListeners = new Set<() => void>();

/** Called after the zones were saved, so cached per-activity numbers can be dropped. Returns an unsubscribe. */
export function onZonesChanged(listener: () => void): () => void {
    changeListeners.add(listener);
    return () => { changeListeners.delete(listener); };
}

const announce = () => changeListeners.forEach(l => l());
