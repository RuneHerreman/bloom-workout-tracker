import { searchWords } from "./foodSearch.ts";

const KEY = "bloom.food.aliases";
const MAX_ALIASES = 200;

type Aliases = Record<string, string>;

const norm = (said: string) => searchWords(said).join(" ");

function read(): Aliases {
    try {
        const parsed: unknown = JSON.parse(localStorage.getItem(KEY) ?? "{}");
        return parsed && typeof parsed === "object" ? parsed as Aliases : {};
    } catch {
        return {};
    }
}

/** The food of yours a described word was last changed to ("wortelwrap" → your Wortelwrap), on this device. */
export function aliasFor(said: string): string | null {
    return read()[norm(said)] ?? null;
}

/** Remembers the food you picked for a described word, so the next description puts it there first. */
export function rememberAlias(said: string, foodId: string): void {
    const key = norm(said);
    if (!key) return;
    try {
        const all = read();
        delete all[key];   // re-added last, so the oldest go first
        const kept = Object.entries({ ...all, [key]: foodId }).slice(-MAX_ALIASES);
        localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(kept)));
    } catch { /* storage full or blocked: it just isn't remembered */ }
}
