import { locale } from "../i18n/index.ts";
import {t} from "../i18n/index.ts";
import type { Exercise } from "../features/exercises/api.ts";
export type WorkoutFilterType = "Cardio" | "Strength" | "Plyometric";

export function dominantType(sets: { type: string }[]): "cardio" | "strength" | "plyometric" | "mix" {
    const cardio   = sets.filter(s => s.type === "Cardio").length;
    const plyo     = sets.filter(s => s.type === "Plyometric").length;
    const strength = sets.length - cardio - plyo;
    if (cardio > 0 && (strength > 0 || plyo > 0)) return "mix";
    if (cardio >= strength && cardio >= plyo) return "cardio";
    if (plyo > strength) return "plyometric";
    return "strength";
}

/** Which cardio a workout is: its first cardio exercise, past any stretching before it. */
export function mainCardio(exercises: { exerciseId: string }[], byId: Record<string, Exercise>): Exercise | null {
    const cardio = exercises.map(e => byId[e.exerciseId]).filter(e => e?.type === "Cardio");
    return cardio.find(e => !/stretch|foam roll/i.test(e.name)) ?? cardio[0] ?? null;
}

export function parseDuration(raw: string | null): [number, number, number] {
    if (!raw) return [0, 0, 0];
    const parts = raw.split(":").map(Number);
    if (parts.length === 3) return [parts[0] ?? 0, parts[1] ?? 0, parts[2] ?? 0];
    if (parts.length === 2) return [0, parts[0] ?? 0, parts[1] ?? 0];
    return [0, 0, parts[0] ?? 0];
}

export function formatDuration(h: number, m: number, s: number): string {
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${pad(h)}:${pad(m)}:${pad(s)}`;
}

export function displayDuration(raw: string | null): string {
    if (!raw) return "—";
    const [h, m, s] = raw.split(":").map(Number);
    if (h) return `${h}h ${m}m`;
    if (m) return `${m}m ${s ?? 0}s`;
    return `${s ?? 0}s`;
}

/** "5 Dec 2026": day first, like every other date in Bloom; the year is left out when it's this year. */
export function formatDate(isoString: string): string {
    const d = new Date(isoString);
    return d.toLocaleDateString(locale(), {
        day: "numeric", month: "short", ...(d.getFullYear() !== new Date().getFullYear() ? { year: "numeric" } : {}),
    });
}

// Compares calendar days in the user's local time zone rather than elapsed
// milliseconds: a log stamped "now" by the server can sit slightly in the future
// relative to the client clock, which used to floor to "-1d ago".
/**
 * Calendar days between a moment and now, in local time: last night's workout is
 * 1 day ago this morning, even if it was under 24 hours ago. Negative in the future.
 * Rounded, so a daylight-saving change (a 23- or 25-hour day) doesn't shift it.
 */
export function daysAgo(isoString: string, now = new Date()): number {
    const then = new Date(isoString);
    const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    return Math.round((startOfDay(now) - startOfDay(then)) / 86_400_000);
}

export function relativeDate(isoString: string): string {
    const diffDays = daysAgo(isoString);
    if (diffDays < 0) return formatDate(isoString);
    if (diffDays === 0) return t("Today");
    if (diffDays === 1) return t("Yesterday");
    if (diffDays < 7) return t("{diffDays}d ago", { diffDays });
    return formatDate(isoString);
}

/** Local-time YYYY-MM-DD for an <input type="date">. */
export function toDateInputValue(isoString: string): string {
    const d = new Date(isoString);
    if (Number.isNaN(d.getTime())) return isoString.split("T")[0] ?? "";
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Moves `isoString` to the local calendar day `dateInput` (YYYY-MM-DD), keeping its time of day. */
export function withDate(isoString: string, dateInput: string): string {
    const [y, m, d] = dateInput.split("-").map(Number);
    const result = new Date(isoString);
    if (Number.isNaN(result.getTime())) {
        const parsed = new Date(dateInput);
        return Number.isNaN(parsed.getTime()) ? isoString : parsed.toISOString();
    }
    // Empty or half-typed input (a date input reports "" for e.g. 31 November): keep the original.
    if (!y || !m || !d) return isoString;
    result.setFullYear(y, m - 1, d);
    return result.toISOString();
}

export function formatWorkoutDate(date: Date): string {
    return date.toLocaleDateString(locale(), {
        weekday: "long", day: "numeric", month: "long", year: "numeric",
    });
}
