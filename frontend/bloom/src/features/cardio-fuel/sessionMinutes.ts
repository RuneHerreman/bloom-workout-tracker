/** The planned or logged cardio time of a session, from its sets. */
import { parseMinutes } from "./duration.ts";

interface CardioSet { type: string; duration?: string | null; distance?: number | null; distanceUnit?: string | null }
export interface CardioExercise { exerciseId: string; sets: CardioSet[] }

const KM: Record<string, number> = { km: 1, miles: 1.609344, meters: 0.001 };

/** "HH:mm:ss" → minutes. */
const minutesOf = (duration: string | null | undefined) => {
    const [h, m, s] = (duration ?? "").split(":").map(Number);
    return (parseMinutes(`${h}:${String(m).padStart(2, "0")}`) ?? 0) + (s || 0) / 60;
};
const kmOf = (set: CardioSet) => (set.distance ?? 0) * (KM[set.distanceUnit ?? "km"] ?? 1);

/** Minutes per km over your last logged sets of this exercise (the median), newest logs first. */
function pace(exerciseId: string, history: { exercises: CardioExercise[] }[]): number | null {
    const paces = history.flatMap(log => log.exercises.filter(e => e.exerciseId === exerciseId).flatMap(e => e.sets))
        .flatMap(s => (minutesOf(s.duration) > 0 && kmOf(s) > 0 ? [minutesOf(s.duration) / kmOf(s)] : []))
        .slice(0, 9).sort((a, b) => a - b);
    return paces.length ? paces[Math.floor(paces.length / 2)] : null;
}

/** Total cardio minutes: a set's duration, else its distance at your pace. Null when there's cardio but nothing to go by. */
export function sessionMinutes(exercises: CardioExercise[], history: { exercises: CardioExercise[] }[] = []): number | null {
    let total = 0;
    for (const exercise of exercises) {
        const perKm = pace(exercise.exerciseId, history);
        for (const set of exercise.sets) {
            if (set.type !== "Cardio") continue;
            total += minutesOf(set.duration) || (perKm ? kmOf(set) * perKm : 0);
        }
    }
    return total > 0 ? Math.round(total) : null;
}

export const hasCardio = (exercises: CardioExercise[]) => exercises.some(e => e.sets.some(s => s.type === "Cardio"));
