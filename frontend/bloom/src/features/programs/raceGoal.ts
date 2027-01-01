import type { Race } from "../cardio-fuel/api.ts";
import type { Exercise } from "../exercises/api.ts";
import { createGoal, getGoals, type CreateGoalBody } from "../goals/api.ts";
import { isWorkout, type LoggedWorkout } from "../logbook/api.ts";

const NAMED: Record<"Run" | "Ride" | "Swim", RegExp> = { Run: /\brun(ning)?\b/i, Ride: /\b(cycling|ride|bike)\b/i, Swim: /\bswim(ming)?\b/i };
const isOf = (e: Exercise, sport: keyof typeof NAMED) => e.type === "Cardio" && (e.discipline ? e.discipline === sport : NAMED[sport].test(e.name));

/** The exercise someone logs a sport under: the one logged most, as a goal only follows its own exercise; else the outdoor one. */
export function exerciseFor(sport: keyof typeof NAMED, exercises: Exercise[], logs: Pick<LoggedWorkout, "exercises" | "kind">[]): Exercise | undefined {
    const times = new Map<string, number>();
    for (const log of logs.filter(isWorkout))
        for (const id of new Set(log.exercises.map(e => e.exerciseId))) times.set(id, (times.get(id) ?? 0) + 1);
    const rank = (e: Exercise) => (times.get(e.id) ?? 0) + (/outdoor/i.test(e.name) ? 0.5 : 0);
    return exercises.filter(e => isOf(e, sport)).sort((a, b) => rank(b) - rank(a))[0];
}

export const runningExercise = (exercises: Exercise[], logs: Pick<LoggedWorkout, "exercises" | "kind">[]) => exerciseFor("Run", exercises, logs);

/**
 * The goal a plan aimed at a race creates (#352): the race's distance in its expected time, due on race day. Its
 * countdown and predicted time come from the goal itself. Null for a race without a distance (a triathlon).
 */
export function raceGoal(race: Race, exercise: Exercise | undefined): Omit<CreateGoalBody, "today"> | null {
    if (!exercise || race.sport !== "Running" || !race.distanceKm) return null;
    return { kind: "CardioTime", target: race.minutes * 60, deadline: race.date, exerciseId: exercise.id, distanceKm: race.distanceKm };
}

/** Sets that goal. `already`: they're faster than it; A goal that was set before stays as it is. */
export async function setRaceGoal(race: Race, exercises: Exercise[], logs: LoggedWorkout[]): Promise<"set" | "none" | "already" | "failed"> {
    const body = raceGoal(race, runningExercise(exercises, logs));
    if (!body) return "none";
    try {
        const same = (await getGoals()).some(g => g.status === "Active" && g.kind === body.kind && g.deadline === body.deadline && g.distanceKm === body.distanceKm);
        if (!same) await createGoal(body);
        return "set";
    } catch (e) {
        return /already there/i.test((e as { error?: string })?.error ?? "") ? "already" : "failed";
    }
}
