
import {t} from "../../i18n/index.ts";/**
 * The muscle tree, as the API's MuscleTree has it: body areas top to bottom, each
 * with the finer muscles in it. An exercise lists an area on its own ("Back": the
 * area in general) or muscles in it ("Lats"); a listed muscle implies its area.
 * A name outside the tree (a custom exercise's) is an area of its own.
 */
export const MUSCLE_TREE: { area: string; muscles: string[] }[] = [
    { area: "Chest", muscles: [] },
    { area: "Back", muscles: ["Lats", "Traps", t("Mid back"), t("Lower back")] },
    { area: "Shoulders", muscles: [t("Front delts"), t("Side delts"), t("Rear delts")] },
    { area: "Arms", muscles: ["Biceps", "Triceps", "Forearms"] },
    { area: "Core", muscles: ["Abs", "Obliques"] },
    { area: "Legs", muscles: ["Quads", "Hamstrings", "Glutes", "Adductors", "Abductors", "Calves"] },
];

/** What a muscle is for: shown under its name in the picker. */
export const MUSCLE_HINTS: Record<string, string> = {
    "Mid back": t("Rhomboids, middle and lower traps"),
    "Lower back": t("Spinal erectors"),
    "Traps": t("Upper traps"),
};

/** Older names (exports, imports from other apps), mapped onto the tree. */
const ALIASES: Record<string, string> = {
    quadriceps: "Quads",
    "upper chest": "Chest",
    "lower chest": "Chest",
    "upper back": t("Mid back"),
    rhomboids: t("Mid back"),
    trapezius: "Traps",
};

const AREA_BY_NAME = new Map<string, string>(
    MUSCLE_TREE.flatMap(({ area, muscles }) => [[area.toLowerCase(), area], ...muscles.map(m => [m.toLowerCase(), area] as [string, string])]),
);
const SPELLING = new Map<string, string>(
    MUSCLE_TREE.flatMap(({ area, muscles }) => [area, ...muscles]).map(n => [n.toLowerCase(), n]),
);

/** The tree's spelling of a name; a name outside the tree comes back trimmed. */
export function canonicalMuscle(name: string): string {
    const key = name.trim().toLowerCase();
    return ALIASES[key] ?? SPELLING.get(key) ?? name.trim();
}

/** The area a name belongs to; a name outside the tree is its own area. */
export function areaOf(name: string): string {
    const c = canonicalMuscle(name);
    return AREA_BY_NAME.get(c.toLowerCase()) ?? c;
}

export const isArea = (name: string) => MUSCLE_TREE.some(a => a.area === canonicalMuscle(name));
export const inTree = (name: string) => AREA_BY_NAME.has(canonicalMuscle(name).toLowerCase());

/** Where an area sits top to bottom; names outside the tree go last. */
export function areaOrder(area: string): number {
    const i = MUSCLE_TREE.findIndex(a => a.area === area);
    return i < 0 ? MUSCLE_TREE.length : i;
}

/**
 * Tidies a list: tree spelling, no duplicates, and an area dropped when a muscle in
 * it is listed (the muscle already implies it).
 */
export function normalizeMuscles(names: string[]): string[] {
    const list: string[] = [];
    for (const n of names.map(canonicalMuscle)) if (n && !list.includes(n)) list.push(n);
    return list.filter(n => !isArea(n) || !list.some(o => !isArea(o) && areaOf(o) === n));
}

/**
 * A tidied list with the one or two main muscles first, as the API stores it. Main muscles that
 * aren't listed are dropped; none left: the first listed is main.
 */
export function mainFirst(names: string[], main?: string[] | null): { targetMuscles: string[]; mainMuscles: string[] } {
    const list = normalizeMuscles(names);
    const picked = normalizeMuscles(main ?? []).filter(m => list.includes(m)).slice(0, 2);
    const mainMuscles = picked.length ? list.filter(m => picked.includes(m)) : list.slice(0, 1);
    return { targetMuscles: [...mainMuscles, ...list.filter(m => !mainMuscles.includes(m))], mainMuscles };
}

/** What one set counts for in each muscle: 1 for a main one, half where the exercise only helps (as MuscleRecovery on the server). */
export function muscleShares(ex: { targetMuscles: string[]; mainMuscles?: string[] | null } | undefined): { muscle: string; share: number }[] {
    const muscles = musclesOf(ex);
    const main = mainFirst(muscles, ex?.mainMuscles).mainMuscles;
    return muscles.map(muscle => ({ muscle, share: main.includes(muscle) ? 1 : 0.5 }));
}

/** The muscles an exercise lists, tidied. */
export const musclesOf = (ex: { targetMuscles: string[] } | undefined): string[] =>
    ex ? normalizeMuscles(ex.targetMuscles) : [];

/**
 * True when work listed as `trained` counts for `name`: the same name, a muscle in
 * that area, or that muscle's area in general.
 */
export function covers(trained: string, name: string): boolean {
    const entry = canonicalMuscle(trained), n = canonicalMuscle(name);
    return entry === n || (isArea(n) && areaOf(entry) === n) || (isArea(entry) && areaOf(n) === entry);
}
