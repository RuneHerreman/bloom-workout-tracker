import type { LoggedWorkout, LoggedSet, LoggedExercise } from "./api.ts";
import type { SetMarker, SetHint } from "./api.ts";
import { isWorkout } from "./api.ts";
import { isWorkingStrengthSet, toKm, toMinutes } from "../insights/analysis.ts";
import type { GetSessionPlanOutput, PlannedSet, SessionPlanExerciseData, WorkoutTemplate } from "../templates/api.ts";
import {
    dominantType as _dominantType,
    daysAgo,
    formatDate,
    relativeDate,
    toDateInputValue,
    withDate,
    displayDuration,
    type WorkoutFilterType,
} from "../../utils/workoutUtils.ts";
import {t} from "../../i18n/index.ts";
import { locale } from "../../i18n/index.ts";

export type LogFilterType = WorkoutFilterType;
export { formatDate, relativeDate, toDateInputValue, withDate, displayDuration };

export function dominantTypeFromLog(log: LoggedWorkout): "cardio" | "strength" | "plyometric" | "mix" {
    return _dominantType(log.exercises.flatMap(ex => ex.sets));
}

export function matchesLogFilter(log: LoggedWorkout, filter: LogFilterType): boolean {
    return log.exercises.flatMap(ex => ex.sets).some(s => s.type === filter);
}

// ── Set markers ───────────────────────────────────────────────────────────────

/** `on`: only for that kind of set; the others fit both. */
export const MARKERS: { value: SetMarker | null; short: string; label: string; hint: string; on?: "lifting" | "cardio" }[] = [
    { value: null,      short: "#", label: t("Working set"), hint: t("A regular set — counts towards numbering") },
    { value: "WarmUp",  short: "W", label: t("Warm-up"),     hint: t("Light prep set, not counted as a working set") },
    { value: "DropSet", short: "D", label: t("Drop set"),    hint: t("Weight reduced right after the previous set"), on: "lifting" },
    { value: "Failure", short: "F", label: t("Failure"),     hint: t("Taken to (or past) muscular failure"), on: "lifting" },
    { value: "Recovery", short: "R", label: t("Recovery"), hint: t("Easy, between two hard parts"), on: "cardio" },
    { value: "CoolDown", short: "C", label: t("Cool-down"), hint: t("Easy, to finish"), on: "cardio" },
];

/** A set between the hard parts has no number of its own: warm-up, recovery, cool-down. */
export const isNumbered = (marker: SetMarker | null | undefined) => marker !== "WarmUp" && marker !== "Recovery" && marker !== "CoolDown";

export function markerShort(marker: SetMarker | null | undefined): string | null {
    if (!marker) return null;
    return MARKERS.find(m => m.value === marker)?.short ?? null;
}

export function markerLabel(marker: SetMarker | null | undefined): string {
    return MARKERS.find(m => m.value === (marker ?? null))?.label ?? t("Working set");
}

/** Working-set numbers per row: a warm-up, recovery or cool-down doesn't advance the count (0). */
export function workingSetNumbers(sets: LoggedSet[]): number[] {
    let n = 0;
    return sets.map(s => (isNumbered(s.marker) ? ++n : 0));
}

// ── Month grouping ────────────────────────────────────────────────────────────

export interface MonthGroup<T> {
    key: string;      // "2026-11"
    label: string;    // "November 2026" (year omitted for the current year)
    items: T[];
}

/** Groups items (already sorted newest-first) into calendar months in local time. */
export function groupByMonth<T>(items: T[], dateOf: (item: T) => string): MonthGroup<T>[] {
    const groups: MonthGroup<T>[] = [];
    const thisYear = new Date().getFullYear();
    for (const item of items) {
        const d = new Date(dateOf(item));
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
        let group = groups.at(-1);
        if (!group || group.key !== key) {
            const label = d.toLocaleDateString(locale(), {
                month: "long",
                ...(d.getFullYear() !== thisYear ? { year: "numeric" } : {}),
            });
            group = { key, label, items: [] };
            groups.push(group);
        }
        group.items.push(item);
    }
    return groups;
}

// ── Previous performance ──────────────────────────────────────────────────────

/**
 * An empty set: nothing is made up for an exercise you've never logged. For one
 * you have, the values from last time ride along as a hint (see withHint).
 */
export function defaultSet(type: string, order = 1): LoggedSet {
    return type === "Cardio"
        ? { type: "Cardio", order, reps: null, weight: null, weightUnit: null, rir: null, marker: null, duration: null, distance: null, distanceUnit: "km" }
        : { type, order, reps: null, weight: null, weightUnit: "kg", rir: null, marker: null, duration: null, distance: null, distanceUnit: null };
}

export type PreviousSetsLookup = (exerciseId: string, beforeIso?: string) => LoggedSet[] | undefined;

/**
 * Builds a lookup for "what did I do last time" per exercise: the sets of the most
 * recent log containing it, optionally only from logs before a given date (so
 * editing an old log prefills from the session before *that* one).
 */
export function buildPreviousSetsLookup(logs: LoggedWorkout[], excludeLogId?: string): PreviousSetsLookup {
    const sorted = logs
        .filter(l => l.id !== excludeLogId && isWorkout(l))
        .sort((a, b) => new Date(b.loggedAt).getTime() - new Date(a.loggedAt).getTime());
    return (exerciseId, beforeIso) => {
        const before = beforeIso ? new Date(beforeIso).getTime() : Infinity;
        for (const log of sorted) {
            if (new Date(log.loggedAt).getTime() >= before) continue;
            const ex = log.exercises.find(e => e.exerciseId === exerciseId && e.sets.length > 0);
            if (ex) return [...ex.sets].sort((a, b) => a.order - b.order);
        }
        return undefined;
    };
}

/** What a set shows (typed value, else its own hint): the hint for the set that follows it. */
export function hintFrom(set: LoggedSet): SetHint {
    return {
        reps: set.reps ?? set.hint?.reps ?? null,
        weight: set.weight ?? set.hint?.weight ?? null,
        duration: set.duration ?? set.hint?.duration ?? null,
        distance: set.distance ?? set.hint?.distance ?? null,
        // Only a target, not the RIR you logged last time: that isn't repeated.
        ...(set.hint?.rir != null ? { rir: set.hint.rir } : {}),
    };
}

/** An empty set of the given type whose placeholders show `reference` (last time's set, or the row above). */
export function hintedSet(type: string, order: number, reference: LoggedSet | undefined): LoggedSet {
    const empty = defaultSet(type, order);
    if (!reference || reference.type !== type) return empty;
    return {
        ...empty,
        weightUnit: reference.weightUnit ?? empty.weightUnit,
        distanceUnit: reference.distanceUnit ?? empty.distanceUnit,
        hint: hintFrom(reference),
    };
}

/** First set for a newly added exercise: empty, with last time's first set as placeholders. */
export function prefilledFirstSet(type: string, previous: LoggedSet[] | undefined): LoggedSet {
    return hintedSet(type, 1, previous?.[0]);
}

/** "Add set": an empty working set showing the row above as placeholders. */
export function duplicateSet(last: LoggedSet, order: number): LoggedSet {
    return hintedSet(last.type, order, last);
}

/**
 * Fills each empty field with the placeholder it showed and drops the client-only
 * hint, giving the sets that get saved. Strength sets with no weight are bodyweight (0).
 */
export function resolveHints(exercises: LoggedExercise[]): LoggedExercise[] {
    return exercises.map(ex => ({
        ...ex,
        sets: ex.sets.map(({ hint, ...set }) => set.type === "Cardio"
            ? { ...set, duration: set.duration ?? hint?.duration ?? null, distance: set.distance ?? hint?.distance ?? null }
            : { ...set, reps: set.reps ?? hint?.reps ?? null, weight: set.weight ?? hint?.weight ?? 0, rir: set.rir ?? hint?.rir ?? null }),
    }));
}

/** The first strength set left without reps (nothing typed, nothing from last time), if any. */
export function findMissingReps(exercises: LoggedExercise[]): { exercise: LoggedExercise; setIndex: number } | null {
    for (const exercise of exercises) {
        const setIndex = exercise.sets.findIndex(s => s.type !== "Cardio" && s.reps == null && s.hint?.reps == null);
        if (setIndex >= 0) return { exercise, setIndex };
    }
    return null;
}

// ── Compact text ─────────────────────────────────────────────────────────────

function fmtNum(n: number): string {
    return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
}

// ── Sorting ──────────────────────────────────────────────────────────────────

/** What a cardio-only log (or several together) is about, for the list: "5.2 km · 26 min" (distance when there is one, then time). Null when it isn't cardio or has neither. */
export function cardioSummary(...logs: Pick<LoggedWorkout, "exercises">[]): string | null {
    const sets = logs.flatMap(l => l.exercises.flatMap(e => e.sets));
    if (sets.length === 0 || sets.some(s => s.type !== "Cardio")) return null;
    const km = sets.reduce((sum, s) => sum + toKm(s.distance, s.distanceUnit), 0);
    const min = Math.round(sets.reduce((sum, s) => sum + toMinutes(s.duration), 0));
    const parts = [
        km > 0 ? `${Math.round(km * 10) / 10} km` : null,
        min >= 60 ? `${Math.floor(min / 60)}h ${String(min % 60).padStart(2, "0")}m` : min > 0 ? `${min} min` : null,
    ].filter(Boolean);
    return parts.length ? parts.join(" · ") : null;
}

/** "6 ex · 18 sets": working sets, like the Sets tile in the log; warm-ups are prep, not training. A draft (`planned`) counts every set. */
export function setSummary(log: LoggedWorkout, planned = false): string {
    const exerciseCount = log.exercises.length;
    const setCount = log.exercises.reduce((n, ex) => n + (planned ? ex.sets : ex.sets.filter(isWorkingStrengthSet)).length, 0);
    return setCount === 1 ? t("{exerciseCount} ex · {setCount} set", { exerciseCount, setCount }) : t("{exerciseCount} ex · {setCount} sets", { exerciseCount, setCount });
}

/** "Today", "Tue" in the last week, else the date: a day in as little room as it takes, for one-line rows. */
export function shortDay(iso: string): string {
    const days = daysAgo(iso);
    return days > 0 && days < 7 ? new Date(iso).toLocaleDateString(locale(), { weekday: "short" }) : relativeDate(iso);
}

/** "Mon – Wed": the days a stretch of the list (newest first) covers, one name when it is one day. */
export function daySpan(logs: LoggedWorkout[]): string {
    const [from, to] = [shortDay(logs[logs.length - 1].loggedAt), shortDay(logs[0].loggedAt)];
    return from === to ? from : `${from} – ${to}`;
}

/** A row of the list: one log, or everyday activity that follows on each other, together. */
export interface LogRow { key: string; logs: LoggedWorkout[] }

/** Everyday logs with no workout between them become one row, so the workouts stay easy to find. The key is the oldest one's: a new ride joining on top keeps the row as it was. */
export function collapseEveryday(logs: LoggedWorkout[]): LogRow[] {
    const rows: LoggedWorkout[][] = [];
    logs.forEach((l, i) => {
        if (i > 0 && !isWorkout(l) && !isWorkout(logs[i - 1])) rows[rows.length - 1].push(l);
        else rows.push([l]);
    });
    return rows.map(r => ({ key: r[r.length - 1].id, logs: r }));
}

export const newestFirst = (a: LoggedWorkout, b: LoggedWorkout) => new Date(b.loggedAt).getTime() - new Date(a.loggedAt).getTime();

// ── Template → logged conversion ──────────────────────────────────────────────

/**
 * Template sets become empty logged sets whose placeholders show the plan, else
 * what you did last time (same set position, else the first set). Exercises
 * you've never logged and have no plan for start fully empty.
 */
export function plannedToLogged(s: PlannedSet, order: number, previous: LoggedSet[] | undefined): LoggedSet {
    const ref = previous?.[order - 1] ?? previous?.[0];
    const set = hintedSet(s.type, order, ref);
    const hint = set.hint ?? {};
    return s.type === "Cardio"
        ? { ...set, distanceUnit: s.distanceUnit ?? set.distanceUnit,
            hint: { ...hint, duration: s.duration ?? hint.duration ?? null, distance: s.distance ?? hint.distance ?? null } }
        : { ...set, marker: s.marker ?? null, hint: { ...hint, reps: s.reps ?? hint.reps ?? null, ...(s.rir != null ? { rir: s.rir } : {}) } };
}

/**
 * An exercise of the server's plan as logged sets: its weight, reps and RIR are the placeholders, warm-ups marked. A set
 * the plan has no weight for shows what you did last time, as before; warm-ups only ever show the plan's.
 */
export function planToSets(ex: SessionPlanExerciseData, previous: LoggedSet[] | undefined): LoggedSet[] {
    const working = previous?.filter(s => s.marker !== "WarmUp");
    let n = 0;
    return ex.sets.map((s, i) => {
        const order = i + 1;
        if (s.type === "Cardio") {
            const set = hintedSet(s.type, order, previous?.[i] ?? previous?.[0]);
            const hint = set.hint ?? {};
            return { ...set, hint: { ...hint, duration: s.duration ?? hint.duration ?? null, distance: s.distance ?? hint.distance ?? null } };
        }
        const warmUp = s.marker === "WarmUp";
        const ref = warmUp ? undefined : (working?.[n] ?? working?.[0]);
        if (!warmUp) n++;
        const set = hintedSet(s.type, order, ref);
        const hint = set.hint ?? {};
        return {
            ...set,
            marker: s.marker as SetMarker | null,
            weightUnit: s.weight != null ? ex.weightUnit : set.weightUnit,
            hint: {
                ...hint,
                reps: s.reps ?? hint.reps ?? null,
                weight: s.weight ?? (warmUp ? null : hint.weight ?? null),
                ...(s.rir != null ? { rir: s.rir } : {}),
            },
        };
    });
}

/** The server's plan for a session as the exercises of a draft. */
export function planToExercises(plan: GetSessionPlanOutput, previousSets: PreviousSetsLookup): LoggedExercise[] {
    return plan.exercises.map((ex, i) => ({
        exerciseId: ex.exerciseId,
        order: i + 1,
        gpxData: null,
        note: ex.note ?? null,
        gear: ex.gear ?? [],
        group: ex.group ?? null,
        sets: planToSets(ex, previousSets(ex.exerciseId)),
    }));
}

/** Nothing typed into the exercise yet, so a plan arriving late may still fill its placeholders. */
export function untouched(ex: LoggedExercise): boolean {
    return ex.sets.every(s => s.reps == null && s.weight == null && s.rir == null && s.duration == null && s.distance == null);
}

/**
 * The template as it is, without the server's plan (offline and never planned): no suggested weights.
 * @param eased back after a break: one set less on exercises with three or more (cardio keeps all).
 */
export function templateToExercises(template: WorkoutTemplate, previousSets: PreviousSetsLookup, eased = false): LoggedExercise[] {
    return [...template.exercises]
        .sort((a, b) => a.order - b.order)
        .map((ex, i) => {
            const previous = previousSets(ex.exerciseId);
            const planned = [...ex.sets].sort((a, b) => a.order - b.order);
            if (eased && planned.length >= 3 && planned.every(s => s.type !== "Cardio")) planned.pop();
            return {
                exerciseId: ex.exerciseId,
                order: i + 1,
                gpxData: null,
                note: ex.note ?? null,
                gear: ex.gear ?? [],
                group: ex.group ?? null,
                sets: planned.map((s, j) => plannedToLogged(s, j + 1, previous)),
            };
        });
}

/** One set in parts for the compact view: "80" "kg" "× 4 @2", "5.56" "km" "50m 0s", "12" "reps" "". */
export function setParts(s: LoggedSet): { value: string; unit: string; detail: string } {
    if (s.type === "Cardio") {
        const time = s.duration ? displayDuration(s.duration) : "";
        if (s.distance == null) return { value: time || "—", unit: "", detail: "" };
        const [value, unit] = s.distanceUnit === "meters" ? [String(Math.round(s.distance)), "m"]
            : s.distanceUnit === "miles" ? [fmtNum(s.distance), "mi"]
            : [fmtNum(s.distance), "km"];
        return { value, unit, detail: time };
    }
    const rir = s.rir != null ? ` @${s.rir}` : "";
    if (s.weight != null && s.weight > 0) {
        return { value: fmtNum(s.weight), unit: (s.weightUnit ?? "kg").toLowerCase(), detail: `× ${s.reps ?? "—"}${rir}` };
    }
    return { value: String(s.reps ?? "—"), unit: t("reps"), detail: rir.trim() };
}
