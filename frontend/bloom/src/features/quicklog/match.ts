/**
 * Finds the exercise a quick-log name means: gym shorthand (via the shared exercise search),
 * typo-tolerant (Jaro-Winkler), and nudged towards what you did recently.
 */
import { expand, matchScore } from "../templates/exerciseSearch.ts";

export interface MatchableExercise {
    id: string;
    name: string;
    type: string;
    isCustom?: boolean;
}

export interface ExerciseMatch<T extends MatchableExercise = MatchableExercise> {
    exercise: T;
    /** 0–1 text similarity, before the recency nudge. */
    similarity: number;
    /** Position in the recently-used list (0 = latest), or null. */
    recentRank: number | null;
}

/** Below this a name is not considered a match at all. */
export const MIN_SIMILARITY = 0.85;
/** Candidates this close to the best one are offered as alternatives. */
const CLOSE = 0.2;
/** Largest nudge a recently used exercise gets; never enough to beat a clearly better name. */
const RECENT_BONUS = 0.08;
const RECENT_WINDOW = 30;
const MAX_MATCHES = 5;

const norm = (text: string) => text.toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();

/** Common plurals and spellings people type that the catalog spells differently. */
function singular(word: string): string {
    return word.length > 3 && word.endsWith("s") && !word.endsWith("ss") ? word.slice(0, -1) : word;
}
const normQuery = (text: string) => norm(text).split(" ").map(singular).join(" ");

export function jaroWinkler(a: string, b: string): number {
    if (a === b) return a.length === 0 ? 0 : 1;
    if (!a.length || !b.length) return 0;
    const window = Math.max(0, Math.floor(Math.max(a.length, b.length) / 2) - 1);
    const aMatched = new Array<boolean>(a.length).fill(false);
    const bMatched = new Array<boolean>(b.length).fill(false);
    let matches = 0;
    for (let i = 0; i < a.length; i++) {
        const from = Math.max(0, i - window);
        const to = Math.min(b.length - 1, i + window);
        for (let j = from; j <= to; j++) {
            if (bMatched[j] || a[i] !== b[j]) continue;
            aMatched[i] = true; bMatched[j] = true; matches++;
            break;
        }
    }
    if (matches === 0) return 0;
    let transpositions = 0;
    let k = 0;
    for (let i = 0; i < a.length; i++) {
        if (!aMatched[i]) continue;
        while (!bMatched[k]) k++;
        if (a[i] !== b[k]) transpositions++;
        k++;
    }
    const jaro = (matches / a.length + matches / b.length + (matches - transpositions / 2) / matches) / 3;
    let prefix = 0;
    while (prefix < Math.min(4, a.length, b.length) && a[prefix] === b[prefix]) prefix++;
    return jaro + prefix * 0.1 * (1 - jaro);
}

/** How well `name` fits `query`, 0–1. */
export function similarity(name: string, query: string): number {
    const q = normQuery(query);
    if (!q) return 0;
    const n = norm(name);
    const lexical = matchScore(name, query);
    // matchScore: 0 = name starts with it, ~1 = every word starts a name word, 2 = letters appear inside.
    let best = lexical === null ? 0 : lexical === 0 ? 0.97 : lexical < 2 ? Math.max(0.86, 0.95 - (lexical - 1) * 2) : 0.8;
    best = Math.max(best, jaroWinkler(q, n));
    // Typos in the first words of a longer name: compare against the same-length opening of the name.
    best = Math.max(best, jaroWinkler(q, n.slice(0, q.length)) * 0.97);
    if (!q.includes(" ") && q.length >= 4) {
        for (const word of n.split(" ")) best = Math.max(best, jaroWinkler(q, word) * 0.95);
    }
    // Every word you typed has to be in the name (give or take a typo): "incline db curls" is not "Incline Dumbbell Press".
    const nameWords = n.split(" ");
    const covered = expand(query).map(singular).every(w =>
        nameWords.some(nw => nw.startsWith(w) || nw.startsWith(singular(w)) || (w.length >= 4 && jaroWinkler(w, singular(nw)) >= 0.88)));
    if (!covered) best = Math.min(best, 0.7);
    // The exact name is never outranked by recency.
    return n === q ? 1.2 : Math.min(1, best);
}

/**
 * Best matches first. Similarity decides; among comparable names the one you used more
 * recently wins (a small bonus, so "row" offers the row you actually do before the others).
 */
export function matchExercises<T extends MatchableExercise>(
    query: string,
    exercises: readonly T[],
    recentIds: readonly string[] = [],
    limit = MAX_MATCHES,
): ExerciseMatch<T>[] {
    if (!norm(query)) return [];
    const rank = new Map<string, number>();
    recentIds.slice(0, RECENT_WINDOW).forEach((id, i) => { if (!rank.has(id)) rank.set(id, i); });

    const scored = exercises
        .map(exercise => ({
            exercise,
            similarity: similarity(exercise.name, query),
            recentRank: rank.get(exercise.id) ?? null,
        }))
        .filter(m => m.similarity >= MIN_SIMILARITY);

    const total = (m: ExerciseMatch<T>) =>
        m.similarity + (m.recentRank === null ? 0 : RECENT_BONUS * (1 - m.recentRank / RECENT_WINDOW));
    scored.sort((a, b) => total(b) - total(a) || a.exercise.name.length - b.exercise.name.length || a.exercise.name.localeCompare(b.exercise.name));

    if (scored.length === 0) return [];
    const top = total(scored[0]);
    return scored.filter(m => total(m) >= top - CLOSE).slice(0, limit);
}

/** Exercise ids by how recently they were logged (latest first), from logs in any order. */
export function recentExerciseIds(
    logs: readonly { loggedAt: string; exercises: readonly { exerciseId: string }[] }[],
): string[] {
    const seen = new Set<string>();
    const ids: string[] = [];
    const sorted = [...logs].sort((a, b) => new Date(b.loggedAt).getTime() - new Date(a.loggedAt).getTime());
    for (const log of sorted) {
        for (const ex of log.exercises) {
            if (!seen.has(ex.exerciseId)) { seen.add(ex.exerciseId); ids.push(ex.exerciseId); }
        }
    }
    return ids;
}
