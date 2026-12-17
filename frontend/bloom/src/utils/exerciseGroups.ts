import type { ExerciseGroup } from "../assets/js/data/apiShared.ts";

/** Anything in a template or log that can sit in a superset or circuit. */
export interface Groupable {
    group?: ExerciseGroup | null;
}

const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

/** "A1": the label shown for a grouped exercise, or null for a normal one. */
export function groupLabel(item: Groupable): string | null {
    return item.group ? `${item.group.letter}${item.group.position}` : null;
}

/** Reads "A1" / "b2" (or {letter, position}, as the API has it) back into a group; anything else is no group. */
export function parseGroup(raw: unknown): ExerciseGroup | null {
    if (raw && typeof raw === "object") {
        const { letter, position } = raw as { letter?: unknown; position?: unknown };
        return typeof letter === "string" && typeof position === "number" ? parseGroup(`${letter}${position}`) : null;
    }
    const m = /^\s*([A-Za-z])\s*(\d{1,2})\s*$/.exec(typeof raw === "string" ? raw : "");
    return m && Number(m[2]) > 0 ? { letter: m[1]!.toUpperCase(), position: Number(m[2]) } : null;
}

/**
 * Brings the groups of an ordered list back into a valid shape, the way the backend wants them:
 * a group is a run of neighbouring exercises with the same letter, at least two long, lettered
 * A, B, C... in list order and numbered 1, 2, 3... Runs of one (after an unlink, a delete or a
 * drag) turn back into normal exercises. Exercises are returned in the same order.
 */
export function normalizeGroups<T extends Groupable>(list: T[]): T[] {
    const runs: { start: number; end: number }[] = [];
    list.forEach((item, i) => {
        const letter = item.group?.letter;
        if (!letter) return;
        const last = runs.at(-1);
        if (last && last.end === i - 1 && list[last.start]!.group!.letter === letter) last.end = i;
        else runs.push({ start: i, end: i });
    });

    const out = list.map(item => (item.group ? { ...item, group: null } : item));
    let next = 0;
    for (const { start, end } of runs) {
        if (end === start) continue;
        const letter = LETTERS[next++ % LETTERS.length]!;
        for (let i = start; i <= end; i++) out[i] = { ...list[i]!, group: { letter, position: i - start + 1 } };
    }
    return out;
}

/** True when `item` could be linked with the exercise below it (there is one, and they aren't linked already). */
export function canLinkWithNext<T extends Groupable>(list: T[], index: number): boolean {
    const a = list[index]?.group;
    const b = list[index + 1]?.group;
    return index >= 0 && index + 1 < list.length && !(a && b && a.letter === b.letter);
}

/** Puts exercise `index` and the one below it in the same group (a superset, or a longer circuit). */
export function linkWithNext<T extends Groupable>(list: T[], index: number): T[] {
    if (!canLinkWithNext(list, index)) return list;
    const above = list[index]!.group;
    const below = list[index + 1]!.group;
    const letter = above?.letter ?? below?.letter ?? "~";
    return normalizeGroups(list.map((item, i) => {
        const joins = i === index || i === index + 1 || (below && item.group?.letter === below.letter && i > index);
        return joins ? { ...item, group: { letter, position: 0 } } : item;
    }));
}

/** Cuts the link between exercise `index` and the one below it; each side stays together if it still has two. */
export function unlinkAfter<T extends Groupable>(list: T[], index: number): T[] {
    const letter = list[index]?.group?.letter;
    if (!letter) return list;
    return normalizeGroups(list.map((item, i) =>
        i > index && item.group?.letter === letter ? { ...item, group: { letter: "~", position: 0 } } : item));
}

export interface GroupFlags {
    /** How many exercises are in this one's group (0 outside a group): two make a superset, more a circuit. */
    groupSize: number;
    /** Linked with the exercise above / below it. */
    linkedPrev: boolean;
    linkedNext: boolean;
    /** The "link with next" action applies. */
    canLinkNext: boolean;
}

export function groupFlags<T extends Groupable>(list: T[], index: number): GroupFlags {
    const letter = list[index]?.group?.letter;
    return {
        linkedPrev: !!letter && list[index - 1]?.group?.letter === letter,
        linkedNext: !!letter && list[index + 1]?.group?.letter === letter,
        canLinkNext: canLinkWithNext(list, index),
        groupSize: letter ? list.filter(e => e.group?.letter === letter).length : 0,
    };
}

/** The colour slot (0-3) of a group, by letter, so neighbouring groups differ. */
export function groupColor(group: ExerciseGroup): number {
    return Math.max(0, LETTERS.indexOf(group.letter)) % 4;
}

/** Class names and data attributes for an exercise card or row in a group (nothing for a normal exercise). */
export function groupAttrs(group: ExerciseGroup | null | undefined, flags?: Pick<GroupFlags, "linkedPrev" | "linkedNext">) {
    if (!group) return { className: "", data: {} as Record<string, string | number> };
    return {
        className: ` in-group${flags?.linkedPrev ? " group-linked-prev" : ""}${flags?.linkedNext ? " group-linked-next" : ""}`,
        data: { "data-group": group.letter, "data-group-position": group.position, "data-group-color": groupColor(group) },
    };
}

/**
 * Where to go after finishing set `setIndex` of member `member` of a group of `sizes.length` exercises:
 * the same set of the next exercise, and round the group again (next set of the first exercise)
 * after the last one. Members that have no such set are skipped. Null when the round is over.
 */
export function nextInRound(sizes: number[], member: number, setIndex: number): { member: number; setIndex: number } | null {
    const n = sizes.length;
    const rounds = Math.max(...sizes);
    for (let step = 1; step <= n * rounds; step++) {
        const p = member + step;
        const m = p % n;
        const s = setIndex + Math.floor(p / n);
        if (s >= rounds) return null;
        if (s < sizes[m]!) return { member: m, setIndex: s };
    }
    return null;
}
