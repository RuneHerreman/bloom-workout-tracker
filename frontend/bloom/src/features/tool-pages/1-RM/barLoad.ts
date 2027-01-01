// From a weight to what goes on the bar: rounding, the plates on each side and the warm-up before it.
import { roundDownToStep } from "../../../utils/bodyMath.ts";

/** Catalogue lifts done with a bar, by what it usually weighs. The catalogue itself doesn't say; your own pick wins. */
const BAR_LIFTS: Record<number, readonly string[]> = {
    25: ["Trap Bar Deadlift"],
    20: [
        "Barbell Curl", "Barbell Row", "Behind The Back Barbell Shrug", "Behind The Neck Press", "Bench Press", "Clean And Jerk", "Close Grip Bench Press",
        "Deadlift", "Decline Bench Press", "Deficit Deadlift", "Front Squat", "Good Morning", "Hang Clean", "Hang Snatch", "Hip Thrust", "Incline Bench Press",
        "JM Press", "Overhead Press", "Overhead Squat", "Pause Squat", "Pendlay Row", "Power Clean", "Push Press", "Rack Pull", "Romanian Deadlift",
        "Safety Bar Squat", "Seal Row", "Snatch", "Squat", "Stiff Leg Deadlift", "Sumo Deadlift", "Thruster", "Zercher Squat",
    ],
    10: ["EZ Bar Curl", "Skull Crusher"],
};

/** The weight of the bar a lift is usually done with; null = no bar (dumbbells, a cable, a machine). */
export function usualBar(name: string): number | null {
    for (const [kg, names] of Object.entries(BAR_LIFTS)) if (names.includes(name)) return Number(kg);
    return /barbell/i.test(name) ? 20 : null;
}

export const BARS = [10, 15, 20, 25] as const;
export const SMALL_PLATES = [0.5, 1.25, 2.5] as const;
export const STEPS = [1.25, 2.5, 5] as const;

export interface Equipment {
    /** Null = no bar: the weight is only rounded, to `step`. */
    barKg: number | null;
    /** The smallest plate there is a pair of. */
    smallestKg: number;
    step: number;
}

const PLATES = [25, 20, 15, 10, 5, 2.5];
/** Half-kilo plates come in a set with 1, 1.5 and 2. */
const SMALLER: Record<number, number[]> = { 2.5: [], 1.25: [1.25], 0.5: [2, 1.5, 1, 0.5] };

/** The most you can load without going over `kg`. Under the bar's own weight there's nothing to load. */
export function loadable(kg: number, { barKg, smallestKg, step }: Equipment): number {
    if (barKg === null) return roundDownToStep(kg, step);
    return kg < barKg ? roundDownToStep(kg, 2 * smallestKg) : barKg + roundDownToStep(kg - barKg, 2 * smallestKg);
}

/** What goes on each side, heaviest first; null without a bar or under its weight. */
export function platesPerSide(kg: number, { barKg, smallestKg }: Equipment): number[] | null {
    if (barKg === null || kg < barKg) return null;
    const out: number[] = [];
    let left = (kg - barKg) / 2;
    for (const plate of [...PLATES, ...(SMALLER[smallestKg] ?? [])])
        while (left >= plate - 1e-9) { out.push(plate); left -= plate; }
    return out;
}

export interface WarmUp { kg: number; reps: number }

/** Lighter sets on the way up: fewer reps as it gets heavier. Two that round to the same weight are one. */
const WARM_UPS = [{ share: 0.5, reps: 5 }, { share: 0.7, reps: 3 }, { share: 0.85, reps: 1 }];

export function warmUps(workKg: number, equipment: Equipment): WarmUp[] {
    const { barKg } = equipment;
    const out: WarmUp[] = barKg !== null && barKg < workKg ? [{ kg: barKg, reps: 10 }] : [];
    for (const { share, reps } of WARM_UPS) {
        const kg = loadable(workKg * share, equipment);
        // Lighter than the empty bar doesn't exist.
        if (kg >= (barKg ?? 0) && kg > (out.at(-1)?.kg ?? 0) && kg < workKg) out.push({ kg, reps });
    }
    return out;
}
