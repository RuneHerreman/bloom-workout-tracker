import type { Race } from "../cardio-fuel/api.ts";
import { mondayOf, shiftDate } from "../food/timeline.ts";
import { isTrained, weekOf, weekSlots, type Slot } from "../programs/programMath.ts";
import { isIntervals } from "../programs/lifting.ts";
import type { SessionPlans } from "../programs/sessionMatch.ts";
import type { ProgramData, ProgramWeekData } from "../programs/types.ts";
import { planWeeks, raceSports, weekdayOf, type PlannedSession, type PlanSport, type Recent } from "./racePlan.ts";

/** What each day of a running plan trains, read back from its templates. Days of lifting aren't in it. */
export function sessionsOf(program: ProgramData, plans: SessionPlans): PlannedSession[] {
    return program.days.flatMap((d): PlannedSession[] => {
        const template = plans.templates.get(d.templateId);
        const sport = template?.exercises.map(e => plans.sports.get(e.exerciseId)).find(s => s === "Run" || s === "Ride" || s === "Swim") as PlanSport | undefined;
        if (!template || !sport) return [];
        return [{ weekday: d.weekday, sport, kind: isIntervals(template) ? "intervals" : d.longRun ? "long" : "easy" }];
    });
}

type Logs = Parameters<typeof weekSlots>[2];

/**
 * The Monday of a whole week without any of its cardio, when that was last week and there are at least two weeks to go: the one
 * thing Bloom offers to rebuild for. Anything smaller only shows the gap. Being sick or skipping on purpose counts too, as the legs don't know why.
 */
export function missedWeek(program: ProgramData, logs: Logs, today: string, plans: SessionPlans): string | null {
    if (!program.raceId || !program.endDate) return null;
    const monday = shiftDate(mondayOf(today), -7), now = weekOf(program, today);
    if (!now || monday < mondayOf(program.startDate!) || mondayOf(program.endDate) < shiftDate(mondayOf(today), 7)) return null;
    const cardio = new Set(sessionsOf(program, plans).map(s => s.weekday));
    const slots = weekSlots(program, monday, logs, today, plans).filter((s: Slot) => cardio.has(weekdayOf(s.plannedOn)));
    return slots.length > 0 && !slots.some(isTrained) ? monday : null;
}

/** The weeks from this one on, made again from what was done lately; what was behind and the lifting stay as they were. */
export function rebuiltWeeks(program: ProgramData, race: Race, recent: Recent, today: string, plans: SessionPlans): ProgramWeekData[] {
    const from = weekOf(program, today)!.number - 1, sessions = sessionsOf(program, plans);
    const known = raceSports(race).some(s => sessions.some(x => x.sport === s.sport));
    if (!known) return program.weeks;
    const fresh = planWeeks({ weeks: program.weeks.length - from, race, recent, sessions, raceWeekday: weekdayOf(race.date) });
    return program.weeks.map((w, i) => i < from ? w : {
        ...w, deload: fresh[i - from]!.deload, cardioKm: fresh[i - from]!.cardioKm, distances: fresh[i - from]!.distances,
    });
}
