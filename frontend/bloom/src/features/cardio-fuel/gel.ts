import { DEFAULT_GEL_G } from "./fuelMath.ts";

const KEY = "bloom.cardiofuel.gel";

export function readGel(): number {
    try { return Number(localStorage.getItem(KEY)) || DEFAULT_GEL_G; } catch { return DEFAULT_GEL_G; }
}

export function rememberGel(grams: string) {
    try { localStorage.setItem(KEY, grams); } catch { /* not remembered */ }
}
