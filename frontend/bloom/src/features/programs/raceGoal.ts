import type { Race } from "../cardio-fuel/api.ts";
import type { Exercise } from "../exercises/api.ts";
import type { CreateGoalBody } from "../goals/api.ts";
import { isWorkout, type LoggedWorkout } from "../logbook/api.ts";

const isRun = (e: Exercise) => e.type === "Cardio" && (e.discipline ? e.discipline === "Run" : /\brun(ning)?\b/i.test(e.name));

/** The run to hang the goal on: the one logged most, as a goal only follows its own exercise; else running outdoors. */
export function runningExercise(exercises: Exercise[], logs: Pick<LoggedWorkout, "exercises" | "kind">[]): Exercise | undefined {
    const times = new Map<string, number>();
    for (const log of logs.filter(isWorkout))
        for (const id of new Set(log.exercises.map(e => e.exerciseId))) times.set(id, (times.get(id) ?? 0) + 1);
    const rank = (e: Exercise) => (times.get(e.id) ?? 0) + (/outdoor/i.test(e.name) ? 0.5 : 0);
    return exercises.filter(isRun).sort((a, b) => rank(b) - rank(a))[0];
}

/**
 * The goal a plan aimed at a race creates (#352): the race's distance in its expected time, due on race day. Its
 * countdown and predicted time come from the goal itself. Null for a race without a distance (a triathlon).
 */
export function raceGoal(race: Race, exercise: Exercise | undefined): Omit<CreateGoalBody, "today"> | null {
    if (!exercise || race.sport !== "Running" || !race.distanceKm) return null;
    return { kind: "CardioTime", target: race.minutes * 60, deadline: race.date, exerciseId: exercise.id, distanceKm: race.distanceKm };
}
