import { useSyncExternalStore } from "react";
import { fetchFromServer } from "../../assets/js/data/apiClient.ts";
import { useFeature } from "../../context/PreferencesContext.tsx";
import { offlineCache } from "../../offline/offlineCache.ts";
import { useLoad } from "../insights/metric/useLoad.ts";

export type InjuryArea = "Neck" | "Shoulder" | "Elbow" | "Wrist" | "Chest" | "UpperBack" | "LowerBack" | "Hip" | "Thigh" | "Knee" | "Calf" | "Ankle";
export type InjurySide = "Left" | "Right";

export interface InjuryData {
    id: string;
    area: InjuryArea;
    /** null = both, or not said. */
    side: InjurySide | null;
    /** The first day (yyyy-MM-dd). */
    start: string;
    /** The last day; null = still there. */
    end: string | null;
    /** The exercises to avoid: the user's own list. */
    avoid: string[];
    /** Looked at and fine to do. */
    fine: string[];
    /** Neither, but the area probably affects them: never offered as a swap. */
    notAsSwap: string[];
}

export interface GetInjuriesOutput { injuries: InjuryData[] }
export interface SaveInjuryOutput { injury: InjuryData }
export interface SuggestInjuryExercisesOutput { exerciseIds: string[] }

export interface InjuryBody { area: InjuryArea; start: string; avoid: string[]; fine: string[]; side?: InjurySide | null; end?: string | null }

// What's on screen asks again after a write (`useLoad` keys on the version).
let version = 0;
const waiting = new Set<() => void>();
const subscribe = (f: () => void) => { waiting.add(f); return () => { waiting.delete(f); }; };
function changed() {
    version++;
    waiting.forEach(f => f());
}

const getInjuries = async () =>
    (await offlineCache.withFallback("injuries", () => fetchFromServer<GetInjuriesOutput>("injuries", "GET"))).injuries;

const NONE: InjuryData[] = [];

/** Every injury, the latest first; none while they load, and with Sick days and injuries switched off. */
export function useInjuries(): InjuryData[] {
    const on = useFeature("sickDays");
    const v = useSyncExternalStore(subscribe, () => version);
    const { data } = useLoad(on ? `injuries:${v}` : null, getInjuries, undefined, true);
    return on ? data ?? NONE : NONE;
}

export async function suggestInjuryExercises(area: InjuryArea): Promise<string[]> {
    return (await fetchFromServer<SuggestInjuryExercisesOutput>(`injuries/suggestions?area=${area}`, "GET")).exerciseIds;
}

export async function saveInjury(id: string | null, body: InjuryBody): Promise<void> {
    await fetchFromServer<SaveInjuryOutput>(id ? `injuries/${id}` : "injuries", id ? "PUT" : "POST", body);
    changed();
}

export async function deleteInjury(id: string): Promise<void> {
    await fetchFromServer<void>(`injuries/${id}`, "DELETE");
    changed();
}
