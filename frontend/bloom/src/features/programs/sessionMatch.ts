import type { Exercise } from "../exercises/api.ts";
import type { WorkoutTemplate } from "../templates/api.ts";
import { parseDuration } from "../../utils/workoutUtils.ts";

/** A loose workout can only be the planned session from half of it on; from 80% the session is done, in between partly. */
export const PAIRS_FROM = 0.5;
export const DONE_FROM = 0.8;

interface SessionSet { type: string; duration: string | null; distance: number | null; distanceUnit: string | null }
export interface SessionExercise { exerciseId: string; sets: SessionSet[] }

/** What the program's days ask for, and which sport each exercise is. */
export interface SessionPlans { templates: ReadonlyMap<string, WorkoutTemplate>; sports: ReadonlyMap<string, string> }

export const sessionPlans = (templates: WorkoutTemplate[], exercises: Pick<Exercise, "id" | "discipline">[]): SessionPlans => ({
    templates: new Map(templates.map(entry => [entry.id, entry])),
    sports: new Map(exercises.flatMap(e => e.discipline ? [[e.id, e.discipline] as const] : [])),
});

/** How far a session got: 7 of 12 km, 20 of 60 min. */
export interface SessionAmount { done: number; planned: number; unit: "km" | "min" }

export interface SessionShare {
    /** 0 (another sport) to 1 (all of it, or more). */
    share: number;
    /** Only for a session of one sport with a distance or time. */
    amount: SessionAmount | null;
}

interface Total { km: number; seconds: number }
const LIFTING = "lifting";
const KM_PER_MILE = 1.609344;

/** The cardio added up per sport (a machine without one is its own sport); lifting only as being there. */
function totals(exercises: readonly SessionExercise[], sports: ReadonlyMap<string, string>): Map<string, Total> {
    const out = new Map<string, Total>();
    for (const { exerciseId, sets } of exercises)
        for (const set of sets) {
            const sport = set.type === "Cardio" ? sports.get(exerciseId) ?? exerciseId : LIFTING;
            const total = out.get(sport) ?? { km: 0, seconds: 0 };
            out.set(sport, total);
            if (sport === LIFTING) continue;
            const [h, m, s] = parseDuration(set.duration);
            total.km += (set.distance ?? 0) * (/^mi/i.test(set.distanceUnit ?? "") ? KM_PER_MILE : 1);
            total.seconds += h * 3600 + m * 60 + s;
        }
    return out;
}

/** One sport of the plan against what was done of it: by distance, else by time. */
function shareOf(planned: Total, done: Total | undefined): SessionShare {
    if (!done) return { share: 0, amount: null };
    const by = (got: number, asked: number, unit: SessionAmount["unit"]): SessionShare =>
        // The right sport, but without the number to hold it against: no more than partly.
        got > 0 ? { share: Math.min(1, got / asked), amount: { done: got, planned: asked, unit } } : { share: PAIRS_FROM, amount: null };
    if (planned.km > 0) return by(done.km, planned.km, "km");
    if (planned.seconds > 0) return by(done.seconds / 60, planned.seconds / 60, "min");
    return { share: 1, amount: null };
}

/** How much of a planned session a logged workout is: the average over the plan's sports (half a ride-and-run without the run). */
export function sessionShare(planned: readonly SessionExercise[], logged: readonly SessionExercise[], sports: ReadonlyMap<string, string>): SessionShare {
    const plan = [...totals(planned, sports)], did = totals(logged, sports);
    if (plan.length === 0) return { share: 1, amount: null };
    const shares = plan.map(([sport, total]) => shareOf(total, did.get(sport)));
    // Rounded: 9.6 of 12 km is 80%, not a hair under it.
    return { share: Math.round(shares.reduce((sum, s) => sum + s.share, 0) / shares.length * 1000) / 1000, amount: shares.length === 1 ? shares[0]!.amount : null };
}
