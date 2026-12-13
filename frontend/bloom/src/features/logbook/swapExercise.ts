import type { LoggedExercise, LoggedSet } from "./api.ts";
import type { PlannedSet } from "../templates/api.ts";
import { normalizeGroups } from "../../utils/exerciseGroups.ts";

/** A set is done once something was typed into it; a placeholder alone is still to do. */
const isDone = (s: LoggedSet) => s.reps != null || s.weight != null || s.duration != null || s.distance != null;

/** What a set still asks for, without the weight: that comes from the new exercise's own history. */
export const planOf = (s: LoggedSet): PlannedSet => ({
    type: s.type as PlannedSet["type"],
    order: s.order,
    reps: s.reps ?? s.hint?.reps ?? null,
    rir: s.hint?.rir ?? null,
    duration: s.duration ?? s.hint?.duration ?? null,
    distance: s.distance ?? s.hint?.distance ?? null,
    distanceUnit: s.distanceUnit,
});

/**
 * Swaps the exercise at `order`. Done sets stay with the old exercise and the new one follows it with the rest (at least
 * one); without any, it takes the old one's place. Either way it stays in the superset.
 */
export function swapLogged(
    list: LoggedExercise[], order: number, exerciseId: string,
    toSet: (plan: PlannedSet, order: number) => LoggedSet,
): LoggedExercise[] {
    const at = list.findIndex(e => e.order === order);
    const old = list[at];
    if (!old) return list;
    const sorted = [...old.sets].sort((a, b) => a.order - b.order);
    const done = sorted.filter(isDone);
    let rest = sorted.filter(s => !isDone(s));
    if (rest.length === 0 && sorted.length > 0) rest = [sorted[sorted.length - 1]!];
    const sets = rest.map((s, i) => ({ ...toSet(planOf(s), i + 1), marker: s.marker ?? null }));
    const fresh: LoggedExercise = { exerciseId, order: old.order, sets, gpxData: null, note: null, gear: [], group: old.group ?? null };
    const kept = done.length === 0 ? [] : [{ ...old, sets: done.map((s, i) => ({ ...s, order: i + 1 })) }];
    return normalizeGroups([...list.slice(0, at), ...kept, fresh, ...list.slice(at + 1)])
        .map((e, i) => ({ ...e, order: i + 1 }));
}
