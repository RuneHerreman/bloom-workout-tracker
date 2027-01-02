import type { ShoppingItemData } from "./types.ts";

const KEY = "bloom.food.shopping";

/** What was ticked off: how much of it, and until which day that was for. */
type Ticks = Record<string, { grams: number | null; until: string }>;

function read(): Ticks {
    try {
        const parsed: unknown = JSON.parse(localStorage.getItem(KEY) ?? "{}");
        return parsed && typeof parsed === "object" ? parsed as Ticks : {};
    } catch {
        return {};
    }
}

/**
 * What's in your basket, on this device. Ticking covers the amount on the list then: plan more of it and it's open again,
 * and once the last day it was for has passed, next week's is too.
 */
export function readTicks(today: string): Ticks {
    return Object.fromEntries(Object.entries(read()).filter(([, tick]) => tick.until >= today));
}

export function isTicked(ticks: Ticks, item: ShoppingItemData): boolean {
    const tick = ticks[item.key];
    return !!tick && (item.grams ?? 0) <= (tick.grams ?? 0);
}

export function toggleTick(ticks: Ticks, item: ShoppingItemData): Ticks {
    const next = { ...ticks };
    if (isTicked(ticks, item)) delete next[item.key];
    else next[item.key] = { grams: item.grams, until: item.until };
    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* storage full or blocked: ticked until you leave the page */ }
    return next;
}
