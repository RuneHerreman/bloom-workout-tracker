import type { Exercise } from "../exercises/api.ts";
import { areaOf } from "../exercises/muscles.ts";
import type { WorkoutTemplate } from "../templates/api.ts";
import { WEEKDAYS } from "./programMath.ts";
import type { ProgramDayData } from "./types.ts";

// Lifting around hard runs and rides: what Bloom proposes, never what it does by itself.

/** The exercises that mainly work the legs. */
export const legExercises = (exercises: Pick<Exercise, "id" | "targetMuscles" | "mainMuscles">[]): Set<string> =>
    new Set(exercises.filter(e => areaOf((e.mainMuscles?.length ? e.mainMuscles : e.targetMuscles)[0] ?? "") === "Legs").map(e => e.id));

/** From this many leg sets on, a session is felt in the next day's run. */
const LEG_SETS = 4;

const isCardio = (template: WorkoutTemplate) => template.exercises.some(e => e.sets.some(s => s.type === "Cardio"));
const isLegDay = (template: WorkoutTemplate, legs: ReadonlySet<string>) => template.exercises
    .filter(e => legs.has(e.exerciseId)).reduce((n, e) => n + e.sets.filter(s => s.type !== "Cardio" && s.marker !== "WarmUp").length, 0) >= LEG_SETS;

/** More than one stretch: intervals. */
export const isIntervals = (template: WorkoutTemplate) => isCardio(template) && template.exercises.some(e => e.sets.length > 1 && e.sets.every(s => s.type === "Cardio"));

export type LiftingAdvice =
    /** Swap two days of lifting, or a lifting day and a rest day. */
    | { kind: "swap"; weekday: string; with: string; hard: string; days: ProgramDayData[] }
    /** No order of the days helps: a third fewer leg sets. */
    | { kind: "lighter"; weekday: string; hard: string; days: ProgramDayData[] };

/**
 * Legs the day before a long run, a long ride or intervals: another order of the lifting and rest days first, else fewer
 * leg sets. Cardio days stay where they are, because each has its own distances. Null when nothing is in the way.
 */
export function liftingAdvice(days: ProgramDayData[], templates: ReadonlyMap<string, WorkoutTemplate>, legs: ReadonlySet<string>): LiftingAdvice | null {
    const at = (list: ProgramDayData[], weekday: string) => list.find(d => d.weekday === weekday);
    const templateOn = (list: ProgramDayData[], weekday: string) => { const day = at(list, weekday); return day && templates.get(day.templateId); };
    const conflicts = (list: ProgramDayData[]) => WEEKDAYS.flatMap((weekday, i) => {
        const next = WEEKDAYS[(i + 1) % 7]!;
        const today = templateOn(list, weekday), tomorrow = templateOn(list, next);
        return today && tomorrow && !at(list, weekday)!.lighterLegs && isLegDay(today, legs)
            && isCardio(tomorrow) && (at(list, next)!.longRun || isIntervals(tomorrow)) ? [{ weekday, hard: next }] : [];
    });
    const [first, ...more] = conflicts(days);
    if (!first) return null;
    const swapped = (a: string, b: string) => days.map(d => d.weekday === a ? { ...d, weekday: b } : d.weekday === b ? { ...d, weekday: a } : d);
    // A lifting day before a rest day: the week keeps its rhythm.
    const others = WEEKDAYS.filter(w => { const other = templateOn(days, w); return w !== first.weekday && (!at(days, w) || (other && !isCardio(other))); })
        .sort((a, b) => Number(!at(days, a)) - Number(!at(days, b)));
    const better = others.find(w => conflicts(swapped(first.weekday, w)).length <= more.length);
    return better ? { kind: "swap", ...first, with: better, days: swapped(first.weekday, better) }
        : { kind: "lighter", ...first, days: days.map(d => d.weekday === first.weekday ? { ...d, lighterLegs: true } : d) };
}

/** Legs in the last days before the race: better skipped. */
export const LEGS_BEFORE_RACE_DAYS = 3;
export const hasLegs = (template: WorkoutTemplate | undefined, legs: ReadonlySet<string>) => !!template && isLegDay(template, legs);
