import { DEFAULT_GEL_G } from "./fuelMath.ts";

const KEY = "bloom.cardiofuel.gel";

export function readGel(): number {
    try { return Number(localStorage.getItem(KEY)) || DEFAULT_GEL_G; } catch { return DEFAULT_GEL_G; }
}

export function rememberGel(grams: string) {
    try { localStorage.setItem(KEY, grams); } catch { /* not remembered */ }
}

const FUEL_KEY = "bloom.cardiofuel.bottle";

/** The bottle size (ml) of the sugar water you fuel with; null = gels. */
export function readBottle(): number | null {
    try { return Number(localStorage.getItem(FUEL_KEY)) || null; } catch { return null; }
}

export function rememberBottle(ml: number | null) {
    try { if (ml) localStorage.setItem(FUEL_KEY, String(ml)); else localStorage.removeItem(FUEL_KEY); } catch { /* not remembered */ }
}
