import { loggedKg } from "../../utils/bodyweight.ts";
import { MAX_CREDIBLE_KG } from "../../utils/bodyMath.ts";
import type { LoggedSet, LoggedWorkout } from "./api.ts";

/** Twice your best, and at least this much over it: a good day doesn't do that, an extra digit does. */
const FACTOR = 2;
const MIN_JUMP_KG = 20;

const heaviest = (sets: LoggedSet[]) =>
    Math.max(0, ...sets.filter(s => s.type !== "Cardio" && s.weight != null).map(loggedKg).filter(kg => kg <= MAX_CREDIBLE_KG));

/** The heaviest set of an exercise in the other workouts, in kg; 0 when there is none. */
export const bestLoggedKg = (logs: LoggedWorkout[], exerciseId: string, exceptId?: string) =>
    heaviest(logs.filter(l => l.id !== exceptId).flatMap(l => l.exercises).filter(e => e.exerciseId === exerciseId).flatMap(e => e.sets));

/** A weight that looks like a typo next to your best: the question to ask about it, or null. It never stops you from saving. */
export function weightDoubt(sets: LoggedSet[], bestKg: number): string | null {
    const top = Math.max(0, ...sets.filter(s => s.type !== "Cardio" && s.weight != null).map(loggedKg));
    const kg = (n: number) => `${n.toLocaleString("en-GB", { maximumFractionDigits: 1 })} kg`;
    if (bestKg > 0 && top >= bestKg * FACTOR && top - bestKg >= MIN_JUMP_KG) return `${kg(top)} is far above your best of ${kg(bestKg)}. Is that right?`;
    return top > MAX_CREDIBLE_KG ? `${kg(top)} is a lot. Is that right?` : null;
}
