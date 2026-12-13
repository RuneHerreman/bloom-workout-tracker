import { covers, musclesOf } from "./muscles.ts";
import type { Exercise } from "./api.ts";

/** How many alternatives a swap suggests. */
const SHOWN = 8;

/**
 * What could stand in for an exercise: the same type, sharing muscles with it, most shared first and among equals the
 * ones you've logged most. `exclude` are the exercises already there.
 */
export function similarExercises(
    current: Exercise, all: Exercise[], exclude: ReadonlySet<string>, logged: ReadonlyMap<string, number> = new Map(),
): Exercise[] {
    const muscles = musclesOf(current);
    return all
        .filter(e => e.type === current.type && e.id !== current.id && !exclude.has(e.id))
        .map(e => ({ e, shared: muscles.filter(m => musclesOf(e).some(t => covers(t, m))).length }))
        .filter(x => x.shared > 0)
        .sort((a, b) => b.shared - a.shared
            || (logged.get(b.e.id) ?? 0) - (logged.get(a.e.id) ?? 0)
            || a.e.name.localeCompare(b.e.name))
        .slice(0, SHOWN)
        .map(x => x.e);
}
