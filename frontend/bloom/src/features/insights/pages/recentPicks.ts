import { useState } from "react";

const KEY = "bloom.insights.recentExercises";
/** What fits in the bar without turning it into the whole list. */
export const BAR = 5;

function read(): string[] {
    try {
        const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
        return Array.isArray(saved) ? saved.filter(x => typeof x === "string") : [];
    } catch { return []; }
}

/** The exercises looked up last on this device, newest first. */
export function useRecentPicks() {
    const [recent, setRecent] = useState(read);
    const addRecent = (id: string) => {
        const next = [id, ...recent.filter(x => x !== id)].slice(0, BAR);
        setRecent(next);
        try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* private mode: just don't remember */ }
    };
    return { recent, addRecent };
}

/**
 * The bar: what was looked up last, filled up with what is done most (`items` come in that order). The one on screen is
 * always in it, in the last place when a link opened it.
 */
export function barExercises<T extends { id: string }>(items: T[], recent: string[], selected: string | null): T[] {
    const looked = recent.flatMap(id => items.find(i => i.id === id) ?? []);
    const bar = [...looked, ...items.filter(i => !recent.includes(i.id))].slice(0, BAR);
    const on = items.find(i => i.id === selected);
    return !on || bar.includes(on) ? bar : [...bar.slice(0, BAR - 1), on];
}
