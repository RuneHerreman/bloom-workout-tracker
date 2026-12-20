import type { Race } from "../cardio-fuel/api.ts";
import type { Exercise } from "../exercises/api.ts";
import type { CreateGoalBody } from "../goals/api.ts";

/** A running exercise to hang the goal on: the first cardio exercise named like a run. */
export const runningExercise = (exercises: Exercise[]) => exercises.find(e => e.type === "Cardio" && /\brun/i.test(e.name));

/**
 * The goal a plan aimed at a race creates (#352): the race's distance in its expected time, due on race day. Its
 * countdown and predicted time come from the goal itself. Null for a race without a distance (a triathlon).
 */
export function raceGoal(race: Race, exercise: Exercise | undefined): Omit<CreateGoalBody, "today"> | null {
    if (!exercise || race.sport !== "Running" || !race.distanceKm) return null;
    return { kind: "CardioTime", target: race.minutes * 60, deadline: race.date, exerciseId: exercise.id, distanceKm: race.distanceKm };
}
