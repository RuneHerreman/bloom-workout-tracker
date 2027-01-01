import { useState } from "react";
import { readBottle, readGel, rememberBottle, rememberGel } from "./gel.ts";
import { DEFAULT_GEL_G } from "./fuelMath.ts";
import type { FuelItem, Weather } from "./fuelPack.ts";

const KEY = "bloom.cardiofuel.bag";
/** A medium one. */
export const BANANA_G = 27;
export const BOTTLES = [500, 750] as const;

/** What you take along, remembered on this device. The gel's size and sugar water instead of gels are shared with your races. */
export interface FuelBag {
    gel: boolean;
    drink: boolean;
    banana: boolean;
    bottleMl: number;
    weather: Weather;
    foods: FuelItem[];
}

function read(): FuelBag {
    const bottle = readBottle();
    const start: FuelBag = { gel: !bottle, drink: !!bottle, banana: false, bottleMl: bottle ?? 500, weather: "mild", foods: [] };
    try {
        const saved = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<FuelBag> | null;
        if (!saved) return start;
        return {
            gel: saved.gel === true, drink: saved.drink === true, banana: saved.banana === true,
            bottleMl: BOTTLES.find(b => b === saved.bottleMl) ?? start.bottleMl,
            weather: saved.weather === "cool" || saved.weather === "hot" ? saved.weather : "mild",
            foods: Array.isArray(saved.foods) ? saved.foods.filter(f => f && typeof f.id === "string" && typeof f.name === "string" && f.grams > 0) : [],
        };
    } catch {
        return start;
    }
}

export function useFuelBag() {
    const [bag, setBag] = useState(read);
    const [gel, setGel] = useState(() => String(readGel()));
    function change(next: Partial<FuelBag>) {
        const merged = { ...bag, ...next };
        setBag(merged);
        try { localStorage.setItem(KEY, JSON.stringify(merged)); } catch { /* not remembered */ }
        rememberBottle(merged.drink && !merged.gel ? merged.bottleMl : null);
    }
    return {
        bag, change, gel,
        gelG: Number(gel) > 0 ? Number(gel) : DEFAULT_GEL_G,
        changeGel: (grams: string) => { setGel(grams); rememberGel(grams); },
    };
}
