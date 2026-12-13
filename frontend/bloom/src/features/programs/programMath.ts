import { atTime, isoDate, mondayOf, shiftDate } from "../food/timeline.ts";
import type { WorkoutTemplate } from "../templates/api.ts";
import type { ProgramData, ProgramWeekData } from "./types.ts";

export const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] as const;

export const activeProgram = (programs: ProgramData[]) => programs.find(p => p.startDate) ?? null;

/** Which week of the program `date` falls in; week 1 is the calendar week it starts in. Null before or after it. */
export function weekOf(program: ProgramData, date: string): { number: number; plan: ProgramWeekData } | null {
    if (!program.startDate) return null;
    const passed = Math.round((atTime(mondayOf(date), 12).getTime() - atTime(mondayOf(program.startDate), 12).getTime()) / (7 * 864e5));
    if (passed < 0 || (!program.repeats && passed >= program.weeks.length)) return null;
    const index = passed % program.weeks.length;
    return { number: index + 1, plan: program.weeks[index]! };
}

export type SlotStatus = "planned" | "done" | "missed" | "skipped";

export interface Slot {
    /** The day the program puts it on; what a move or skip refers to. */
    plannedOn: string;
    /** The day it's on now. */
    date: string;
    templateId: string;
    status: SlotStatus;
}

interface Done { templateId?: string | null; loggedAt: string }

/** The workouts of the week `date` is in. A logged workout counts for one of them, the one on its own day first. */
export function weekSlots(program: ProgramData, date: string, logs: Done[], today: string): Slot[] {
    if (!weekOf(program, date)) return [];
    const monday = mondayOf(date);
    const slots = WEEKDAYS.flatMap((weekday, i) => {
        const plannedOn = shiftDate(monday, i);
        const day = program.days.find(d => d.weekday === weekday);
        if (!day || plannedOn < program.startDate!) return [];
        const change = program.changes.find(c => c.date === plannedOn);
        return [{ plannedOn, date: change?.to ?? plannedOn, templateId: day.templateId, skipped: !!change && !change.to }];
    }).sort((a, b) => a.date.localeCompare(b.date));

    const open = logs.map(l => ({ templateId: l.templateId, date: isoDate(new Date(l.loggedAt)) })).filter(l => mondayOf(l.date) === monday);
    const done = new Set<string>();
    for (const sameDay of [true, false])
        for (const slot of slots) {
            if (done.has(slot.plannedOn) || slot.skipped) continue;
            const at = open.findIndex(l => l.templateId === slot.templateId && (!sameDay || l.date === slot.date));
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
