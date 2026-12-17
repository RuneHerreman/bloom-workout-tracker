import { MAX_REPS, estimateOneRepMax, repsToFailure, weightForReps, roundDownToStep } from "../../utils/bodyMath.ts";
import { loggedKg } from "../../utils/bodyweight.ts";
import type { LoggedSet, LoggedWorkout, SessionAdvice } from "./api.ts";
import {t} from "../../i18n/index.ts";

// Suggested weights (#89): shown as placeholders, the user always decides. The rules are written down in
// .agents/docs/readiness.md. Pure functions, so they also work offline from the cached logs.

/** "Recent" for the one rep max: the best set of the last six weeks, else of the last session with the exercise. */
const RECENT_DAYS = 42;
/** Smallest jump with ordinary plates: 2 × 1.25 kg. */
const PLATE_STEP = { kg: 2.5, lbs: 5 };
/** A break this long is worth easing back in after; from twice that, the second session is eased too. */
export const BREAK_DAYS = 14;

const DAY = 86_400_000;
const dayOf = (iso: string | Date) => {
    const d = new Date(iso);
    return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY);
};
const unitOf = (s: LoggedSet): keyof typeof PLATE_STEP => s.weightUnit?.toLowerCase() === "lbs" ? "lbs" : "kg";
/** Sets that say something about strength: real working sets with a weight. A set to failure counts; a drop set is tired. */
const isWorkingSet = (s: LoggedSet) =>
    s.type !== "Cardio" && s.marker !== "WarmUp" && s.marker !== "DropSet" && (s.weight ?? 0) > 0 && (s.reps ?? 0) > 0;

/** What the exercise's past says: the sets of the last session with it, and the one rep maxes to work from. */
interface ExerciseHistory {
    unit: keyof typeof PLATE_STEP;
    lastSets: LoggedSet[];
    lastMax: number;
    recentMax: number;
}

/** A bodyweight exercise is worked out on the total load, body weight included. */
const inTotal = (s: LoggedSet, ownKg: number | null): LoggedSet =>
    ownKg === null || s.type === "Cardio" ? s : { ...s, weight: s.loadKg ?? ownKg + loggedKg(s), weightUnit: "kg" };

function historyOf(logs: LoggedWorkout[], exerciseId: string, now: Date, ownKg: number | null): ExerciseHistory | null {
    const sessions = logs
        .filter(l => new Date(l.loggedAt) <= now)
        .map(l => ({ day: dayOf(l.loggedAt), at: new Date(l.loggedAt).getTime(), sets: l.exercises.filter(e => e.exerciseId === exerciseId).flatMap(e => e.sets).map(s => inTotal(s, ownKg)).filter(isWorkingSet) }))
        .filter(s => s.sets.length > 0)
        .sort((a, b) => b.at - a.at);
    if (sessions.length === 0) return null;
    const unit = unitOf(sessions[0].sets[0]);
    const best = (sets: LoggedSet[]) => Math.max(0, ...sets.filter(s => unitOf(s) === unit).map(s => estimateOneRepMax(s.weight!, s.reps!, s.rir)?.estimate ?? 0));
    const lastMax = best(sessions[0].sets);
    const recentMax = best(sessions.filter(s => dayOf(now) - s.day <= RECENT_DAYS).flatMap(s => s.sets)) || lastMax;
    return recentMax > 0 ? { unit, lastSets: sessions[0].sets.filter(s => unitOf(s) === unit), lastMax, recentMax } : null;
}

/** The weight for `reps` with `rir` left from a one rep max, rounded down to what the plates allow. */
export function loadFor(oneRepMax: number, reps: number, rir: number, step = PLATE_STEP.kg): number {
    // Easing can ask for more reps to failure than the formulas go up to; the lightest load they know then.
    return roundDownToStep(weightForReps(oneRepMax, reps, Math.min(rir, MAX_REPS - reps)), step);
}

export interface SetTarget {
    /** The set's number, to take last session's RIR when the template names none. */
    order: number;
    reps: number | null | undefined;
    plannedRir?: number | null;
}

export interface SuggestedLoad {
    /** On a bodyweight exercise: what to add, or (below 0) the assistance. */
    weight: number;
    weightUnit: "kg" | "lbs";
    /** Null when neither the plan, the last session nor the easing names one. */
    rir: number | null;
}

export type Suggester = (exerciseId: string, target: SetTarget) => SuggestedLoad | null;

/** The kilos of your own body an exercise moves today; null when it isn't a bodyweight exercise. */
export type OwnWeight = (exerciseId: string) => number | null;

/** Suggests loads from the logs, held or eased as `advice` says. Null for a set it knows nothing about. */
export function buildSuggester(logs: LoggedWorkout[], advice: SessionAdvice | null | undefined, now = new Date(), ownWeight: OwnWeight = () => null): Suggester {
    const cache = new Map<string, ExerciseHistory | null>();
    return (exerciseId, { order, reps, plannedRir }) => {
        const own = ownWeight(exerciseId);
        if (!cache.has(exerciseId)) cache.set(exerciseId, historyOf(logs, exerciseId, now, own));
        const history = cache.get(exerciseId);
        if (!history || !reps || reps > MAX_REPS) return null;

        const { unit, lastSets, lastMax, recentMax } = history;
        const extra = advice?.extraRir ?? 0;
        const lastRir = (lastSets[order - 1] ?? lastSets[0])?.rir ?? null;
        const known = plannedRir ?? lastRir;
        // A set logged without RIR counts as taken to failure (bodyMath), so without one aim for the same again.
        const rir = (known ?? 0) + extra;
        // Past the formulas' reach nothing is suggested, unless it's only the easing that takes it there.
        if (repsToFailure(reps, known) > MAX_REPS) return null;

        const step = PLATE_STEP[unit];
        // What goes on the belt (or the assistance) is rounded, not the total.
        const toLog = (total: number) => roundDownToStep(total - (own ?? 0), step);
        let weight = toLog(loadFor(recentMax, reps, rir, 0));
        if (advice?.low) weight = Math.max(Math.min(weight, own === null ? heldLoad(lastSets, lastMax, reps, rir, step) : toLog(heldLoad(lastSets, lastMax, reps, rir, 0))), weight - step);
        weight = weight === 0 ? 0 : weight;
        return weight + (own ?? 0) > 0 && (own !== null || weight > 0) ? { weight, weightUnit: unit, rir: known === null && extra === 0 ? null : rir } : null;
    };
}

/** What you lifted last time for at least these reps; when you did fewer, what last session's best set is worth. */
function heldLoad(lastSets: LoggedSet[], lastMax: number, reps: number, rir: number, step: number): number {
    const lifted = lastSets.filter(s => s.reps! >= reps).map(s => s.weight!);
    return lifted.length > 0 ? Math.max(...lifted) : loadFor(lastMax, reps, rir, step);
}

/** Puts a suggested weight (and RIR) in a set's placeholders. */
export function withSuggestion(set: LoggedSet, exerciseId: string, suggest: Suggester | undefined, plannedRir?: number | null): LoggedSet {
    if (!suggest || set.type === "Cardio") return set;
    const s = suggest(exerciseId, { order: set.order, reps: set.reps ?? set.hint?.reps, plannedRir });
    if (!s) return set;
    return {
        ...set,
        weightUnit: set.weightUnit?.toLowerCase() === s.weightUnit ? set.weightUnit : s.weightUnit,
        hint: { ...set.hint, weight: s.weight, ...(s.rir !== null ? { rir: s.rir } : {}) },
    };
}

/**
 * Whether this session comes after a break from lifting, and how much to ease it. A conservative coaching rule, not a
 * research formula: after 14 days 1 rep more in reserve, after 28 days 2 and the session after that 1; one working set less.
 */
export function easeBackIn(logs: LoggedWorkout[], now = new Date()): Pick<SessionAdvice, "extraRir" | "breakDays"> {
    const today = dayOf(now);
    const days = [...new Set(logs
        .filter(l => l.exercises.some(e => e.sets.some(s => s.type !== "Cardio")))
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
