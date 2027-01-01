// What to bring for a session and when to take it: carbs from drink and food, water by the weather, salt.
import { carbRate } from "./fuelMath.ts";

export type Weather = "cool" | "mild" | "hot";

/** ml an hour, within the 400 to 800 that suits most people. */
export const DRINK_ML: Record<Weather, number> = { cool: 400, mild: 500, hot: 700 };
/** g of salt per litre: about 500 mg of sodium, the low end of what ACSM advises for exercise over an hour. */
const SALT_PER_LITRE = 1.25;
const SIP_EVERY = 20;
/** Nothing in the last minutes: it wouldn't be in your blood before the end. */
const LAST_MINUTES = 10;

export interface FuelItem { id: string; name: string; grams: number }

export interface FuelPack {
    gramsPerHour: number;
    /** Everything in the pack together. */
    carbsG: number;
    drinkMl: number;
    saltG: number;
    /** Bottles with carbs in them, and how much in each. */
    mixed: { bottles: number; gramsEach: number } | null;
    water: number;
    food: { item: FuelItem; count: number; at: number[] }[];
    sips: { at: number[]; ml: number };
}

/** Null under an hour: water is enough. */
export function fuelPack({ minutes, limit, weather, bottleMl, mix, items }: {
    minutes: number; limit: number; weather: Weather; bottleMl: number;
    /** Carbs in the bottles too. */
    mix: boolean;
    items: FuelItem[];
}): FuelPack | null {
    const rate = carbRate(minutes, limit);
    if (rate === 0) return null;
    const target = Math.round((rate * minutes) / 60);
    const thirst = (DRINK_ML[weather] * minutes) / 60;
    // A little over a full bottle isn't worth carrying another for.
    let bottles = Math.max(1, Math.ceil(thirst / bottleMl - 0.25));

    // The strongest mix your stomach takes: the limit ÷ 6 % (see sugarPlan).
    const strongest = (bottleMl * (limit / 6)) / 100;
    let mixed: FuelPack["mixed"] = null;
    if (mix && !items.length) {
        bottles = Math.max(bottles, Math.ceil(target / strongest));
        const needed = Math.ceil(target / strongest);
        mixed = { bottles: needed, gramsEach: Math.ceil(target / needed / 5) * 5 };
    } else if (mix) {
        // With food next to it, half the bottles stay water.
        const count = Math.max(1, Math.min(Math.ceil(bottles / 2), Math.floor(target / strongest)));
        mixed = { bottles: count, gramsEach: Math.floor(Math.min(strongest, target / count) / 5) * 5 };
    }

    const left = target - (mixed ? mixed.bottles * mixed.gramsEach : 0);
    const order: FuelItem[] = [];
    for (let sum = 0; items.length && order.length < 60;) {
        const next = items[order.length % items.length]!;
        if (sum + next.grams / 2 > left && (order.length > 0 || mixed)) break;
        order.push(next);
        sum += next.grams;
    }
    // From 20 minutes in, evenly to the last ten.
    const step = order.length > 1 ? (minutes - 30) / (order.length - 1) : 0;
    const times = order.map((_, i) => Math.round(20 + i * step));

    const drinkMl = Math.max(Math.min(Math.round(thirst / 50) * 50, bottles * bottleMl), (mixed?.bottles ?? 0) * bottleMl);
    const sipAt = Array.from({ length: Math.max(1, Math.floor((minutes - LAST_MINUTES) / SIP_EVERY)) }, (_, i) => SIP_EVERY * (i + 1));
    return {
        gramsPerHour: rate,
        carbsG: (mixed ? mixed.bottles * mixed.gramsEach : 0) + order.reduce((sum, i) => sum + i.grams, 0),
        drinkMl,
        saltG: Math.round((drinkMl / 1000) * SALT_PER_LITRE * 10) / 10,
        mixed,
        water: bottles - (mixed?.bottles ?? 0),
        food: items.flatMap(item => {
            const at = times.filter((_, i) => order[i]!.id === item.id);
            return at.length ? [{ item, count: at.length, at }] : [];
        }),
        sips: { at: sipAt, ml: Math.round(drinkMl / sipAt.length / 10) * 10 },
    };
}
