import type { FoodData, RecentFoodData } from "./types.ts";

/** Lower case runs of letters and digits, accents removed ("Crème brûlée" is creme, brulee). */
export const searchWords = (text: string): string[] =>
    text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/** How well a food's name and brand fit the words typed: lower is better. `TYPO` = only the server's forgiving match found it. */
export const TYPO = 3;
export function matchTier(food: Pick<FoodData, "name" | "brand">, query: string): number {
    const text = searchWords(`${food.name} ${food.brand ?? ""}`);
    const tier = (word: string) =>
        text.some(t => t === word || t === `${word}s` || t === `${word}es`) ? 0
        : text.some(t => t.startsWith(word)) ? 1
        : text.some(t => t.includes(word)) ? 2
        : TYPO;
    return Math.max(0, ...searchWords(query).map(tier));
}

/**
 * Whether one of your foods belongs above the common ones: you eat it, or its name has what was typed. A saved food only
 * found through the start of its brand (Milka's cookies for "milk"), another language or a typo goes under them.
 */
export function isStrongMatch(food: FoodData, query: string, usual: RecentFoodData[]): boolean {
    return matchTier(food, query) === 0 || matchTier({ name: food.name, brand: null }, query) < TYPO || usual.some(r => r.food.id === food.id);
}

/** How many words the name has beyond the ones typed: "Mini Paprika" adds none to "paprika", a snack named after the flavour adds three. */
export function extraWords(food: Pick<FoodData, "name">, query: string): number {
    const typed = searchWords(query);
    return searchWords(food.name).filter(w => !typed.some(q => w === q || w === `${q}s` || w === `${q}es` || w.startsWith(q))).length;
}

/**
 * Your foods for a search: the best match first; among equal matches the one that adds the fewest words, then the ones
 * you usually eat (`usual`, most usual first), then the order given. Without a query only `usual` counts.
 */
export function rankFoods(list: FoodData[], query: string, usual: RecentFoodData[]): FoodData[] {
    const place = new Map(usual.map((r, i) => [r.food.id, i]));
    return list
        .map((f, i) => ({ f, i, tier: query ? matchTier(f, query) : 0, extra: query ? extraWords(f, query) : 0, at: place.get(f.id) ?? usual.length }))
        .sort((a, b) => a.tier - b.tier || a.extra - b.extra || a.at - b.at || a.i - b.i)
        .map(x => x.f);
}
