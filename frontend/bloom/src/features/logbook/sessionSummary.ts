import { beatsHeaviest, bothBest, heaviestOf, totalKg, type Heaviest } from "../../utils/bodyweight.ts";
import type { LoggedExercise, LoggedWorkout } from "./api.ts";
import type { Exercise } from "../exercises/api.ts";
import { isWorkingStrengthSet, toKm, toMinutes } from "../insights/analysis.ts";
import { areaOf, areaOrder, muscleShares } from "../exercises/muscles.ts";

export { areaOf };

export interface MuscleSets { muscle: string; sets: number }

/** A body area and the muscles in it, as the exercise library names them. */
export interface MuscleArea { area: string; sets: number; parts: MuscleSets[] }

export interface SessionRecord { exerciseId: string; name: string; weightKg: number; previousKg: number }

export interface SessionSummary {
    /** Working sets only: warm-ups are prep, not training volume. */
    volumeKg: number;
    workingSets: number;
    strengthExercises: number;
    distanceKm: number;
    minutes: number;
    /** Working sets per listed muscle, most first; an area listed on its own counts under the area's name ("General"). */
    muscles: MuscleSets[];
    /** The same, per area with its muscles inside, most first. An exercise counts once per area it touches. */
    areas: MuscleArea[];
    /** Exercises where this session's heaviest working set beats every earlier session. */
    records: SessionRecord[];
    /** The last earlier session with the same name, for "vs last time". */
    previous: { name: string; loggedAt: string; volumeKg: number } | null;
}

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

function workingVolumeKg(exercises: LoggedExercise[]): number {
    return exercises.reduce((t, ex) =>
        t + ex.sets.filter(isWorkingStrengthSet).reduce((s, set) => s + totalKg(set) * (set.reps ?? 0), 0), 0);
}

const heaviest = (ex: LoggedExercise): Heaviest | null =>
    heaviestOf(ex.sets.filter(s => isWorkingStrengthSet(s) && (s.reps ?? 0) > 0 && totalKg(s) > 0));

/**
 * What one session added up to. `history` is every other log; only the ones
 * before `loggedAt` count for records and the comparison.
 */
export function summarizeSession(
    name: string,
    loggedAt: string,
    exercises: LoggedExercise[],
    exerciseInfo: Record<string, Exercise>,
    history: LoggedWorkout[],
): SessionSummary {
    const at = new Date(loggedAt).getTime();
    const earlier = history
        .filter(l => new Date(l.loggedAt).getTime() < at)
        .sort((a, b) => new Date(b.loggedAt).getTime() - new Date(a.loggedAt).getTime());

    let workingSets = 0, strengthExercises = 0, distanceKm = 0, minutes = 0;
    const muscles = new Map<string, number>();
    const areaSets = new Map<string, number>();
    const records: SessionRecord[] = [];

    for (const ex of exercises) {
        for (const s of ex.sets) {
            if (s.type !== "Cardio") continue;
            distanceKm += toKm(s.distance, s.distanceUnit);
            minutes += toMinutes(s.duration);
        }

        const working = ex.sets.filter(isWorkingStrengthSet).length;
        if (!working) continue;
        workingSets += working;
        strengthExercises++;
        const shares = muscleShares(exerciseInfo[ex.exerciseId]);
        const areaShares = new Map<string, number>();
        for (const { muscle, share } of shares) {
            muscles.set(muscle, (muscles.get(muscle) ?? 0) + working * share);
            areaShares.set(areaOf(muscle), Math.max(areaShares.get(areaOf(muscle)) ?? 0, share));
        }
        for (const [a, share] of areaShares) areaSets.set(a, (areaSets.get(a) ?? 0) + working * share);

        const now = heaviest(ex);
        const before = earlier.flatMap(l => l.exercises.filter(e => e.exerciseId === ex.exerciseId).map(heaviest))
            .filter(h => h != null).reduce<Heaviest | null>((a, b) => a ? bothBest(a, b) : b, null);
        // A first time isn't a record: there's nothing to beat yet.
        if (now && before && beatsHeaviest(now, before) && !records.some(r => r.exerciseId === ex.exerciseId)) {
            records.push({ exerciseId: ex.exerciseId, name: exerciseInfo[ex.exerciseId]?.name ?? "Exercise", weightKg: now.totalKg, previousKg: before.totalKg });
        }
    }

    const muscleList = [...muscles.entries()].map(([muscle, sets]) => ({ muscle, sets })).sort((a, b) => b.sets - a.sets || a.muscle.localeCompare(b.muscle));
    const areas = [...areaSets.entries()]
        .map(([area, sets]) => ({ area, sets, parts: muscleList.filter(m => areaOf(m.muscle) === area) }))
        .sort((a, b) => b.sets - a.sets || areaOrder(a.area) - areaOrder(b.area));

    const prev = name.trim() ? earlier.find(l => sameName(l.name, name)) : undefined;

    return {
        volumeKg: workingVolumeKg(exercises),
        workingSets,
        strengthExercises,
        distanceKm,
        minutes,
        muscles: muscleList,
        areas,
        records,
        previous: prev ? { name: prev.name, loggedAt: prev.loggedAt, volumeKg: workingVolumeKg(prev.exercises) } : null,
    };
}
