import { atTime, isoDate, mondayOf, shiftDate } from "../food/timeline.ts";
import type { WorkoutTemplate } from "../templates/api.ts";
import type { ProgramData, ProgramWeekData } from "./types.ts";
import type { Race } from "../cardio-fuel/api.ts";
import { isWorkout, type WorkoutKind } from "../logbook/api.ts";
import { t } from "../../i18n/index.ts";

export const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] as const;

export const activeProgram = (programs: ProgramData[]) => programs.find(p => p.startDate) ?? null;

/** How many of its weeks the program has done by `date`: the calendar's, less those it fell behind after being sick (mirrors the server). */
const weeksPassed = (program: ProgramData, date: string) =>
    Math.round((atTime(mondayOf(date), 12).getTime() - atTime(mondayOf(program.startDate!), 12).getTime()) / (7 * 864e5))
        - (program.shifts ?? []).filter(s => s.from <= date).reduce((n, s) => n + s.weeks, 0);

/** Which week of the program `date` falls in; week 1 is the calendar week it starts in. Null before or after it. */
export function weekOf(program: ProgramData, date: string): { number: number; plan: ProgramWeekData } | null {
    if (!program.startDate) return null;
    const passed = weeksPassed(program, date);
    if (passed < 0 || (!program.repeats && passed >= program.weeks.length) || (program.endDate && mondayOf(date) > program.endDate)) return null;
    const index = passed % program.weeks.length;
    return { number: index + 1, plan: program.weeks[index]! };
}

/**
 * The Monday each week of the block falls on, in the run of it that `monday` is in. After being sick a week can come twice:
 * then the one still to come, or else the last one.
 */
export function blockMondays(program: ProgramData, monday: string): string[] {
    const { length } = program.weeks;
    const at = weeksPassed(program, monday);
    const first = Math.floor(at / length) * length;
    const behind = (program.shifts ?? []).reduce((n, s) => n + s.weeks, 0);
    // This week, then those after it, then those before it.
    const around = [...Array.from({ length: length + behind + 1 }, (_, i) => i), ...Array.from({ length: length + behind }, (_, i) => -1 - i)].map(i => shiftDate(monday, 7 * i));
    return program.weeks.map((_, i) => around.find(m => weeksPassed(program, m) === first + i) ?? shiftDate(monday, 7 * (first + i - at)));
}

export type SlotStatus = "planned" | "done" | "missed" | "skipped";

export interface Slot {
    /** The day the program puts it on; what a move or skip refers to. */
    plannedOn: string;
    /** The day it's on now. */
    date: string;
    templateId: string;
    longRun: boolean;
    fuelRehearsal: boolean;
    status: SlotStatus;
}

interface Done { templateId?: string | null; loggedAt: string; kind?: WorkoutKind }

/**
 * The workouts of the week `date` is in. A logged workout counts for one of them, the one on its own day first; everyday
 * activity never does (a ride to school isn't that day's run).
 */
export function weekSlots(program: ProgramData, date: string, logs: Done[], today: string): Slot[] {
    if (!weekOf(program, date)) return [];
    const monday = mondayOf(date);
    const slots = WEEKDAYS.flatMap((weekday, i) => {
        const plannedOn = shiftDate(monday, i);
        const day = program.days.find(d => d.weekday === weekday);
        if (!day || plannedOn < program.startDate! || (program.endDate && plannedOn > program.endDate)) return [];
        const change = program.changes.find(c => c.date === plannedOn);
        return [{
            plannedOn, date: change?.to ?? plannedOn, templateId: day.templateId,
            longRun: day.longRun, fuelRehearsal: day.fuelRehearsal, skipped: !!change && !change.to,
        }];
    }).sort((a, b) => a.date.localeCompare(b.date));

    const open = logs.filter(isWorkout).map(l => ({ templateId: l.templateId, date: isoDate(new Date(l.loggedAt)) })).filter(l => mondayOf(l.date) === monday);
    const done = new Set<string>();
    for (const sameDay of [true, false])
        for (const slot of slots) {
            if (done.has(slot.plannedOn) || slot.skipped) continue;
            // Its template logged, or that day a workout without one (an imported run has no template).
            const at = open.findIndex(l => (l.templateId === slot.templateId || (!l.templateId && l.date === slot.date)) && (!sameDay || l.date === slot.date));
            if (at >= 0) { done.add(slot.plannedOn); open.splice(at, 1); }
        }

    return slots.map(({ skipped, ...slot }) => ({
        ...slot,
        status: done.has(slot.plannedOn) ? "done" : skipped ? "skipped" : slot.date < today ? "missed" : "planned",
    }));
}

/** A deload keeps this share of the sets. */
export const DELOAD_SETS = 0.6;

/** How many sets a week asks for where the template has `sets`: never below one. */
export const weekSets = (sets: number, week: ProgramWeekData) =>
    Math.max(1, Math.round((sets + week.setDelta) * (week.deload ? DELOAD_SETS : 1)));

/**
 * The template as this week wants it: sets added or taken off, reps moved (never below one) and the week's RIR on every
 * set with reps. Weights aren't the program's business: the logbook fills them in as it always does.
 */
export function adjustTemplate(template: WorkoutTemplate, week: ProgramWeekData): WorkoutTemplate {
    if (week.rir == null && !week.repsDelta && !week.setDelta && !week.deload) return template;
    return {
        ...template,
        exercises: template.exercises.map(exercise => {
            const sets = [...exercise.sets].sort((a, b) => a.order - b.order);
            if (sets.length === 0 || sets.some(s => s.type === "Cardio")) return exercise;
            return {
                ...exercise,
                sets: Array.from({ length: weekSets(sets.length, week) }, (_, i) => {
                    const set = sets[Math.min(i, sets.length - 1)]!;
                    if (set.reps == null) return { ...set, order: i + 1 };
                    return { ...set, order: i + 1, reps: Math.max(1, set.reps + week.repsDelta), rir: week.rir ?? set.rir };
                }),
            };
        }),
    };
}

/** The most a week may ask after one of `previousKm`: 10% more, rounded down to 0.1 km (mirrors the server). */
export const maxNextKm = (previousKm: number) => Math.floor(Math.round(previousKm * 1.1 * 1e6) / 1e6 * 10) / 10;

/**
 * The first week asking for more than 10% over the last non-recovery week before it, with the most it may be;
 * null when the cardio grows within the cap.
 */
export function cardioGrowthIssue(weeks: ProgramWeekData[]): { week: number; max: number } | null {
    let previous: number | null = null;
    for (const [i, w] of weeks.entries()) {
        if (w.cardioKm == null) continue;
        if (previous != null && w.cardioKm > maxNextKm(previous)) return { week: i + 1, max: maxNextKm(previous) };
        if (!w.deload) previous = w.cardioKm;
    }
    return null;
}

/** Whole days from `today` to `date` (0 on the day itself). */
export const daysUntil = (date: string, today: string) =>
    Math.round((atTime(date, 12).getTime() - atTime(today, 12).getTime()) / 864e5);

/** "12 days to Half", "Half is tomorrow". */
export function countdown(race: Pick<Race, "name" | "date">, today: string): string {
    const days = Math.max(0, daysUntil(race.date, today));
    return days === 0 ? t("{name} is today", { name: race.name }) : days === 1 ? t("{name} is tomorrow", { name: race.name }) : t("{days} days to {name}", { days, name: race.name });
}
