import { isWorkout, type LoggedWorkout, type SessionAdvice } from "./api.ts";
import {t} from "../../i18n/index.ts";

// The note above a session (#89): readiness and easing back in after a break. The suggested weights themselves are
// worked out on the server (GET templates/{id}/plan, exercises/{id}/plan); the rules are in .agents/docs/readiness.md.
// This part stays in the app so a blank session started offline still gets its note.

/** A break this long is worth easing back in after; from twice that, the second session is eased too. */
export const BREAK_DAYS = 14;

const DAY = 86_400_000;
const dayOf = (iso: string | Date) => {
    const d = new Date(iso);
    return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY);
};

/**
 * Whether this session comes after a break from lifting, and how much to ease it. A conservative coaching rule, not a
 * research formula: after 14 days 1 rep more in reserve, after 28 days 2 and the session after that 1; one working set less.
 */
export function easeBackIn(logs: LoggedWorkout[], now = new Date()): Pick<SessionAdvice, "extraRir" | "breakDays"> {
    const today = dayOf(now);
    const days = [...new Set(logs
        .filter(l => isWorkout(l) && l.exercises.some(e => e.sets.some(s => s.type !== "Cardio")))
        .map(l => dayOf(l.loggedAt))
        .filter(d => d < today))].sort((a, b) => b - a);
    if (days.length === 0) return { extraRir: 0, breakDays: 0 };
    const gap = today - days[0];
    if (gap >= BREAK_DAYS) return { extraRir: gap >= 2 * BREAK_DAYS ? 2 : 1, breakDays: gap };
    const gapBefore = days.length > 1 ? days[0] - days[1] : 0;
    return gapBefore >= 2 * BREAK_DAYS ? { extraRir: 1, breakDays: gapBefore } : { extraRir: 0, breakDays: 0 };
}

/** What to take into account in a session starting now; null when there is nothing. */
export function sessionAdvice(logs: LoggedWorkout[], readiness: { low: boolean; reasons: string[] } | null, now = new Date()): SessionAdvice | null {
    const eased = easeBackIn(logs, now);
    return readiness?.low || eased.breakDays > 0 ? { low: readiness?.low ?? false, reasons: readiness?.reasons ?? [], ...eased } : null;
}

/** The note above the session: what was changed and why, one line each. */
export function adviceLines(advice: SessionAdvice): string[] {
    const lines: string[] = [];
    if (advice.low) lines.push(t("Readiness is low, so the suggested weights are held back."), ...advice.reasons);
    if (advice.breakDays > 0) {
        const weeks = Math.floor(advice.breakDays / 7);
        lines.push(t("You're back after {weeks} weeks without lifting, so this starts easier: {extraRir} more {value} in reserve and one set less on exercises with three or more.", { weeks, extraRir: advice.extraRir, value: advice.extraRir === 1 ? "rep" : "reps" }));
    }
    return lines;
}
