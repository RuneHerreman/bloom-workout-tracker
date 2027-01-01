// The bar and plates you have, remembered on this device.
import { BARS, SMALL_PLATES, STEPS, usualBar, type Equipment } from "./barLoad.ts";

const KEY = "bloom.1rm.equipment";

export interface SavedEquipment {
    smallestKg: number;
    step: number;
    /** The bar picked for a lift, by exercise id; null = none. */
    bars: Record<string, number | null>;
}

const oneOf = (list: readonly number[], value: unknown, otherwise: number) => (typeof value === "number" && list.includes(value) ? value : otherwise);

export function readEquipment(): SavedEquipment {
    try {
        const saved = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<SavedEquipment>;
        const bars = Object.entries(saved.bars ?? {}).filter(([, kg]) => kg === null || (BARS as readonly number[]).includes(kg));
        return { smallestKg: oneOf(SMALL_PLATES, saved.smallestKg, 1.25), step: oneOf(STEPS, saved.step, 2.5), bars: Object.fromEntries(bars) };
    } catch {
        return { smallestKg: 1.25, step: 2.5, bars: {} };
    }
}

export function rememberEquipment(saved: SavedEquipment) {
    try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch { /* not remembered */ }
}

export const equipmentFor = (saved: SavedEquipment, exerciseId: string, name: string | null): Equipment => ({
    barKg: exerciseId in saved.bars ? saved.bars[exerciseId]! : name ? usualBar(name) : null,
    smallestKg: saved.smallestKg,
    step: saved.step,
});
