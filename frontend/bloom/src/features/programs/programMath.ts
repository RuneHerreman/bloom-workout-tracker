import { atTime, isoDate, mondayOf, shiftDate } from "../food/timeline.ts";
import type { PlannedSet, WorkoutTemplate } from "../templates/api.ts";
import type { ProgramData, ProgramDayData, ProgramWeekData } from "./types.ts";
import type { Race } from "../cardio-fuel/api.ts";
import { isWorkout, type WorkoutKind } from "../logbook/api.ts";
import { DONE_FROM, PAIRS_FROM, sessionShare, type SessionAmount, type SessionExercise, type SessionPlans, type SessionShare } from "./sessionMatch.ts";
import { formatDuration, parseDuration } from "../../utils/workoutUtils.ts";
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

export type SlotStatus = "planned" | "done" | "partly" | "missed" | "skipped";

export interface Slot {
    /** The day the program puts it on; what a move or skip refers to. */
    plannedOn: string;
    /** The day it's on now. */
    date: string;
    templateId: string;
    longRun: boolean;
    fuelRehearsal: boolean;
    status: SlotStatus;
    /** The logged workout that did it. */
    workoutId: string | null;
    /** Partly done: how far it got, when there's a distance or time to go by. */
    amount: SessionAmount | null;
    /** How far it goes this week, when the plan says so. */
    km: number | null;
}

interface Done { id?: string; templateId?: string | null; loggedAt: string; kind?: WorkoutKind; exercises?: SessionExercise[] }

/** It was trained, all of it or partly: nothing left to start, move or skip. */
export const isTrained = (slot: Slot) => slot.status === "done" || slot.status === "partly";

/**
 * The workouts of the week `date` is in. A logged workout counts for one of them: the one it was linked to by hand, else
 * the one whose template it used, else the one on its own day when it's the same sport and at least half of it. Everyday
 * activity never does (a ride to school isn't that day's run).
 */
export function weekSlots(program: ProgramData, date: string, logs: Done[], today: string, plans: SessionPlans): Slot[] {
    const plan = weekOf(program, date)?.plan;
    if (!plan) return [];
    const monday = mondayOf(date);
    const slots = WEEKDAYS.flatMap((weekday, i) => {
        const plannedOn = shiftDate(monday, i);
        const day = program.days.find(d => d.weekday === weekday);
        if (!day || plannedOn < program.startDate! || // Race day is the race.
            (program.endDate && plannedOn >= program.endDate)) return [];
        const change = program.changes.find(c => c.date === plannedOn);
        return [{
            plannedOn, date: change?.to ?? plannedOn, templateId: day.templateId,
            longRun: day.longRun, fuelRehearsal: day.fuelRehearsal, skipped: !!change && !change.to,
            km: plan.distances?.find(d => d.weekday === weekday)?.km ?? null,
        }];
    }).sort((a, b) => a.date.localeCompare(b.date));

    const links = new Map((program.links ?? []).map(l => [l.date, l.workoutId]));
    const linked = new Set(links.values());
    const week = logs.filter(isWorkout).map(l => ({ ...l, date: isoDate(new Date(l.loggedAt)) })).filter(l => mondayOf(l.date) === monday);
    const open = week.filter(l => !l.id || !linked.has(l.id));
    const shareOf = (slot: typeof slots[number], log: Done): SessionShare => {
        const template = plans.templates.get(slot.templateId);
        // A deleted template says nothing about what was planned.
        return template && log.exercises ? sessionShare(withDistance(template, slot.km).exercises, log.exercises, plans.sports) : { share: 1, amount: null };
    };

    const done = new Map<string, SessionShare & { workoutId: string | null }>();
    const take = (slot: typeof slots[number], log: Done, meant: boolean) => {
        const match = shareOf(slot, log);
        // Started from the template or linked by hand, but another sport: a swap, and there's nothing to measure it by.
        done.set(slot.plannedOn, { ...match, share: meant && match.share === 0 ? 1 : match.share, workoutId: log.id ?? null });
        const at = open.findIndex(l => l === log);
        if (at >= 0) open.splice(at, 1);
    };
    for (const slot of slots) {
        const id = links.get(slot.plannedOn), log = id && week.find(l => l.id === id);
        if (log) take(slot, log, true);
    }
    // "Not this workout": it stays open until one is linked. A link to a workout that's gone doesn't count.
    const unlinked = (slot: typeof slots[number]) => links.get(slot.plannedOn) === null;
    for (const sameDay of [true, false])
        for (const slot of slots) {
            if (done.has(slot.plannedOn) || slot.skipped || unlinked(slot)) continue;
            const log = open.find(l => l.templateId === slot.templateId && (!sameDay || l.date === slot.date));
            if (log) take(slot, log, true);
        }
    // An imported run has no template: that day's closest one.
    for (const slot of slots) {
        if (done.has(slot.plannedOn) || slot.skipped || unlinked(slot)) continue;
        const [best] = open.filter(l => !l.templateId && l.date === slot.date).map(log => ({ log, share: shareOf(slot, log).share }))
            .filter(m => m.share >= PAIRS_FROM).sort((a, b) => b.share - a.share);
        if (best) take(slot, best.log, false);
    }

    return slots.map(({ skipped, ...slot }) => {
        const match = done.get(slot.plannedOn);
        const status: SlotStatus = match ? (match.share >= DONE_FROM ? "done" : "partly") : skipped ? "skipped" : slot.date < today ? "missed" : "planned";
        return { ...slot, status, workoutId: match?.workoutId ?? null, amount: status === "partly" ? match!.amount : null };
    });
}

/** "7/12 km": what a partly done session got to; "Partly done" without a number to say it in. */
export const partlyText = ({ amount }: Slot) => amount
    ? `${round(amount.done)}/${round(amount.planned)} ${amount.unit}` : t("Partly done");
const round = (n: number) => Math.round(n * 10) / 10;

const KM_PER_MILE = 1.609344;

const kmOf = (set: PlannedSet) => (set.distance ?? 0) * (/^mi/i.test(set.distanceUnit ?? "") ? KM_PER_MILE : 1);
const longer = (duration: string | null, by: number): string | null => {
    const [h, m, s] = parseDuration(duration), seconds = Math.round((h * 3600 + m * 60 + s) * by);
    return seconds ? formatDuration(Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60) : null;
};
const shorter = (set: PlannedSet, share: number): PlannedSet => {
    if (share >= 1) return set;
    const distance = tenth(set.distance! * share);
    return { ...set, distance, duration: longer(set.duration, distance / set.distance!) };
};
const tenth = (km: number) => Math.max(0.1, Math.round(km * 10) / 10);

/**
 * The template with its run, ride or swim as far as the week asks (mirrors the server): one stretch goes further in the same
 * pace; intervals get more or fewer repeats, as fast as they were, and a shorter warm-up in a light week. Anything else stays.
 */
export function withDistance(template: WorkoutTemplate, km: number | null | undefined): WorkoutTemplate {
    const [exercise, ...more] = template.exercises;
    if (!km || !exercise || more.length || !exercise.sets.length || exercise.sets.some(s => s.type !== "Cardio")) return template;
    const sets = [...exercise.sets].sort((a, b) => a.order - b.order);
    const as = (list: PlannedSet[]) => ({ ...template, exercises: [{ ...exercise, sets: list.map((s, i) => ({ ...s, order: i + 1 })) }] });
    if (sets.length === 1) {
        const set = sets[0]!, planned = kmOf(set);
        return as([{ ...set, distance: km, distanceUnit: "km", duration: planned ? longer(set.duration, km / planned) : null }]);
    }
    if (sets.some(s => !s.distance)) return template;
    const share = km / sets.reduce((sum, s) => sum + kmOf(s), 0);
    const easy = (s: PlannedSet) => s.marker === "WarmUp" || s.marker === "CoolDown" ? shorter(s, share) : s;
    // A repeat: the fast part and the recovery after it.
    const repeats: PlannedSet[][] = [];
    for (const s of sets.filter(x => x.marker !== "WarmUp" && x.marker !== "CoolDown"))
        if (s.marker === "Recovery" && repeats.length) repeats[repeats.length - 1]!.push(s); else repeats.push([s]);
    if (!repeats.length) return template;
    const count = Math.max(1, Math.round(repeats.length * share));
    return as([...sets.filter(s => s.marker === "WarmUp").map(easy), ...Array.from({ length: count }, (_, i) => repeats[Math.min(i, repeats.length - 1)]!).flat(),
        ...sets.filter(s => s.marker === "CoolDown").map(easy)]);
}

/** The program's day a template is done on at `date`: moved there, its own weekday, else the first one it's on (mirrors the server). */
export function dayOf(program: ProgramData, templateId: string, date: string): ProgramDayData | undefined {
    const days = program.days.filter(d => d.templateId === templateId);
    const weekday = (on: string) => WEEKDAYS[(atTime(on, 12).getDay() + 6) % 7]!;
    const moved = program.changes.find(c => c.to === date && days.some(d => d.weekday === weekday(c.date)));
    return days.find(d => d.weekday === weekday(moved?.date ?? date)) ?? days[0];
}

/** A day close to a hard run or ride keeps this share of its leg sets. */
export const LIGHTER_LEGS = 2 / 3;

/** A deload keeps this share of the sets. */
export const DELOAD_SETS = 0.6;

/** How many sets a week asks for where the template has `sets`: never below one. */
export const weekSets = (sets: number, week: ProgramWeekData) =>
    Math.max(1, Math.round((sets + week.setDelta) * (week.deload ? DELOAD_SETS : 1)));

/**
 * The template as this week wants it: sets added or taken off, reps moved (never below one) and the week's RIR on every
 * set with reps. Weights aren't the program's business: the logbook fills them in as it always does.
 */
export function adjustTemplate(template: WorkoutTemplate, week: ProgramWeekData, day?: ProgramDayData, legs: ReadonlySet<string> = new Set()): WorkoutTemplate {
    const adjusted = adjustWeek(withDistance(template, week.distances?.find(d => d.weekday === day?.weekday)?.km), week);
    if (!day?.lighterLegs) return adjusted;
    return { ...adjusted, exercises: adjusted.exercises.map(e => {
        if (!legs.has(e.exerciseId) || e.sets.some(s => s.type === "Cardio")) return e;
        const sets = [...e.sets].sort((a, b) => a.order - b.order), working = sets.filter(s => s.marker !== "WarmUp");
        const keep = new Set(working.slice(0, Math.max(1, Math.round(working.length * LIGHTER_LEGS))));
        return { ...e, sets: sets.filter(s => s.marker === "WarmUp" || keep.has(s)) };
    }) };
}

function adjustWeek(template: WorkoutTemplate, week: ProgramWeekData): WorkoutTemplate {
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
