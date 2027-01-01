import { mondayOf, shiftDate } from "../food/timeline.ts";
import { weekSlots } from "../programs/programMath.ts";
import type { ProgramData } from "../programs/types.ts";
import type { SessionPlans } from "../programs/sessionMatch.ts";
import type { LoggedWorkout } from "../logbook/api.ts";
import type { SickPeriodData } from "./api.ts";

/** Dates are yyyy-MM-dd, so they compare as text. */
export type Period = Pick<SickPeriodData, "start" | "end">;

/** Whether any day from `from` up to and including `to` is a sick day. */
export const sickBetween = (periods: readonly Period[], from: string, to: string) =>
    periods.some(p => p.start <= to && (p.end === null || p.end >= from));

/** How many days from `from` up to and including `to` are sick days. */
export function sickDaysBetween(periods: readonly Period[], from: string, to: string): number {
    let days = 0;
    for (let d = from; d <= to; d = shiftDate(d, 1)) if (sickBetween(periods, d, d)) days++;
    return days;
}

/** The period that's still going. */
export const sickNow = (periods: readonly SickPeriodData[]) => periods.find(p => p.end === null) ?? null;

/** The most the server takes in one go. */
const MAX_SKIPS = 31;

/** The workouts planned from the first sick day to the end of this week that weren't done or skipped: the days the program put them on. */
export function openWorkouts(program: ProgramData, logs: (Pick<LoggedWorkout, "templateId" | "loggedAt" | "kind"> & Partial<LoggedWorkout>)[], sickFrom: string, today: string, plans: SessionPlans): string[] {
    const open: string[] = [];
    for (let monday = mondayOf(sickFrom); monday <= today; monday = shiftDate(monday, 7))
        open.push(...weekSlots(program, monday, logs, today, plans)
            .filter(s => s.date >= sickFrom && (s.status === "planned" || s.status === "missed")).map(s => s.plannedOn));
    return open.slice(-MAX_SKIPS);
}
