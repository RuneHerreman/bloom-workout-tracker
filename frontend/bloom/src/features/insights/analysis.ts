import { beatsHeaviest, bothBest, heaviestOf, totalKg, type Heaviest } from "../../utils/bodyweight.ts";
// Turns raw logs into answers: am I getting stronger, am I consistent,
// is my training balanced, and what needs attention.

import type { LoggedSet, LoggedWorkout } from "../logbook/api.ts";
import type { Exercise } from "../exercises/api.ts";
import { areaOf, muscleShares } from "../exercises/muscles.ts";
import { e1rm, round1 } from "../../utils/bodyMath.ts";
import {t} from "../../i18n/index.ts";

// ── Periods & time buckets ────────────────────────────────────────────────────

const DAY = 86_400_000;

export interface Range { start: Date; end: Date; days: number }

export const inRange = (iso: string, r: Range) => {
    const entry = new Date(iso).getTime();
    return entry >= r.start.getTime() && entry <= r.end.getTime();
};

// ── Set maths ─────────────────────────────────────────────────────────────────

export const toKm = (d: number | null, unit: string | null) => {
    if (d == null) return 0;
    const u = (unit ?? "km").toLowerCase();
    return u === "miles" ? d * 1.609344 : u === "meters" ? d / 1000 : d;
};

export const toMinutes = (dur: string | null) => {
    if (!dur) return 0;
    const [h, m, s] = dur.split(":").map(Number);
    return (h || 0) * 60 + (m || 0) + (s || 0) / 60;
};

export const isWorkingStrengthSet = (s: LoggedSet) => s.type !== "Cardio" && s.marker !== "WarmUp";

// ── Strength: per-exercise progress ───────────────────────────────────────────

export interface ExerciseSession {
    logId: string;
    date: string;
    e1rm: number;
    /** Set with the highest estimated 1RM. */
    topSet: { weight: number; reps: number };
    heaviest: number;
    /** Reps done with the heaviest weight (most reps if that weight was used more than once). */
    heaviestReps: number;
    bestSetVolume: number;
    workingSets: number;
    volumeKg: number;
    /** New best estimated 1RM. */
    /** The heaviest, body weight apart: what a weight record goes by. */
    lifted: Heaviest;
    isPr: boolean;
    /** Heavier set than any earlier session. */
    isWeightPr: boolean;
}

export interface ExerciseProgress {
    id: string;
    name: string;
    muscles: string[];
    /** Every session ever, oldest first (PR flags need the full history). */
    allSessions: ExerciseSession[];
    sessions: ExerciseSession[];
    start: number | null;
    current: number | null;
    changePct: number | null;
    bestE1rm: number;
    bestSet: { weight: number; reps: number; date: string } | null;
    daysSinceImprovement: number | null;
    prsInPeriod: number;
}

export function exerciseProgress(
    logs: LoggedWorkout[], exercises: Record<string, Exercise>, range: Range,
): ExerciseProgress[] {
    const byExercise = new Map<string, ExerciseSession[]>();
    const sorted = [...logs].sort((a, b) => new Date(a.loggedAt).getTime() - new Date(b.loggedAt).getTime());
    for (const log of sorted) {
        for (const ex of log.exercises) {
            const sets = ex.sets.filter(s => isWorkingStrengthSet(s) && totalKg(s) > 0 && (s.reps ?? 0) > 0);
            if (!sets.length) continue;
            let best = 0, top = { weight: 0, reps: 0 }, volume = 0, heaviest = 0, heaviestReps = 0, bestSetVolume = 0;
            for (const s of sets) {
                const kg = totalKg(s);
                const est = e1rm(kg, s.reps!, s.rir); // reps in reserve count as reps left
                volume += kg * s.reps!;
                if (kg > heaviest || (kg === heaviest && s.reps! > heaviestReps)) { heaviest = kg; heaviestReps = s.reps!; }
                bestSetVolume = Math.max(bestSetVolume, kg * s.reps!);
                if (est > best) { best = est; top = { weight: round1(kg), reps: s.reps! }; }
            }
            const list = byExercise.get(ex.exerciseId) ?? [];
            list.push({
                logId: log.id, date: log.loggedAt, e1rm: round1(best), topSet: top,
                heaviest: round1(heaviest), heaviestReps, lifted: heaviestOf(sets)!, bestSetVolume: Math.round(bestSetVolume),
                workingSets: sets.length, volumeKg: Math.round(volume), isPr: false, isWeightPr: false,
            });
            byExercise.set(ex.exerciseId, list);
        }
    }

    const result: ExerciseProgress[] = [];
    for (const [id, all] of byExercise) {
        const info = exercises[id];
        // Progress is measured by heaviest weight: the number people recognise
        // from the gym. Estimated 1RM PRs are still flagged for that chart.
        let bestE1rm = 0;
        let best: Heaviest | null = null;
        let lastImprovement: string | null = null;
        for (let i = 0; i < all.length; i++) {
            const s = all[i];
            if (s.e1rm > bestE1rm) { s.isPr = i > 0; bestE1rm = s.e1rm; } // the first session is the baseline
            if (!best || beatsHeaviest(s.lifted, best)) {
                s.isWeightPr = i > 0;
                lastImprovement = s.date;
            }
            best = best ? bothBest(best, s.lifted) : s.lifted;
        }
        const sessions = all.filter(s => inRange(s.date, range));
        if (!sessions.length) continue;
        const before = all.filter(s => new Date(s.date) < range.start);
        // Start = best before the period (or the first session in it); current = best of the last two sessions.
        // Start = heaviest before the period (or the first session in it); current = heaviest of the last two sessions.
        const start = before.length ? Math.max(...before.map(s => s.heaviest)) : sessions[0].heaviest;
        const current = Math.max(...sessions.slice(-2).map(s => s.heaviest));
        const bestSession = sessions.reduce((a, b) => (b.topSet.weight > a.topSet.weight ? b : a));
        result.push({
            id,
            name: info?.name ?? t("Unknown exercise"),
            muscles: info?.targetMuscles ?? [],
            allSessions: all,
            sessions,
            start,
            current,
            changePct: sessions.length + before.length >= 2 && start > 0 ? Math.round(((current - start) / start) * 100) : null,
            bestE1rm: Math.max(...sessions.map(s => s.e1rm)),
            bestSet: { ...bestSession.topSet, date: bestSession.date },
            daysSinceImprovement: lastImprovement
                ? Math.floor((range.end.getTime() - new Date(lastImprovement).getTime()) / DAY)
                : null,
            prsInPeriod: sessions.filter(s => s.isWeightPr).length,
        });
    }
    // Most-trained first: that's what people look for.
    return result.sort((a, b) => b.sessions.length - a.sessions.length || a.name.localeCompare(b.name));
}

// ── Consistency ───────────────────────────────────────────────────────────────

// ── Muscle balance ────────────────────────────────────────────────────────────

export interface MuscleVolume {
    /** A muscle, or an area tagged on its own ("Back": the area in general). */
    muscle: string;
    area: string;
    setsPerWeek: number;
    lastTrained: string | null;
}

/** Working sets per week for each listed muscle (1 for an exercise's main muscles, half where it helps). */
export function muscleBalance(logs: LoggedWorkout[], exercises: Record<string, Exercise>, range: Range): MuscleVolume[] {
    const sets = new Map<string, number>();
    const last = new Map<string, string>();
    for (const l of logs) {
        if (!inRange(l.loggedAt, range)) continue;
        for (const ex of l.exercises) {
            const n = ex.sets.filter(isWorkingStrengthSet).length;
            if (!n) continue;
            for (const { muscle: m, share } of muscleShares(exercises[ex.exerciseId])) {
                sets.set(m, (sets.get(m) ?? 0) + n * share);
                if (!last.has(m) || l.loggedAt > last.get(m)!) last.set(m, l.loggedAt);
            }
        }
    }
    // Average over the weeks you were actually training in this period, so a
    // long break doesn't make every muscle look under-trained.
    const dates = logs.filter(l => inRange(l.loggedAt, range)).map(l => new Date(l.loggedAt).getTime());
    const spanDays = dates.length ? (Math.max(...dates) - Math.min(...dates)) / DAY + 7 : range.days;
    const weeks = Math.max(1, Math.min(range.days, spanDays) / 7);
    return [...sets.entries()]
        .map(([muscle, n]) => ({ muscle, setsPerWeek: round1(n / weeks), area: areaOf(muscle), lastTrained: last.get(muscle) ?? null }))
        .sort((a, b) => b.setsPerWeek - a.setsPerWeek);
}

/** Commonly cited range of weekly working sets per muscle for growth. */
export const SET_RANGE = { low: 10, high: 20 };

// ── Cardio ────────────────────────────────────────────────────────────────────

export function formatDuration(minutes: number): string {
    const h = Math.floor(minutes / 60);
    const m = Math.round(minutes % 60);
    return h ? `${h}h ${m}m` : `${m}m`;
}

// ── Cardio: per activity ──────────────────────────────────────────────────────

