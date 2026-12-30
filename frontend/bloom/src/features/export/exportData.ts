import { totalKg } from "../../utils/bodyweight.ts";
import type { BodyEntry } from "../body/api.ts";
import type { ExportFoodLogOutput } from "../food/types.ts";
import { describeAmount } from "../food/foodMath.ts";
import type { LoggedWorkout } from "../logbook/api.ts";
import type { WorkoutTemplate } from "../templates/api.ts";
import type { Exercise } from "../exercises/api.ts";
import { parseDuration } from "../../utils/workoutUtils.ts";
import { markerLabel, workingSetNumbers } from "../logbook/logbookUtils.ts";
import { groupLabel } from "../../utils/exerciseGroups.ts";
import { buildXlsx, type CellValue } from "./xlsx.ts";
import {t} from "../../i18n/index.ts";

export type ExportFormat = "csv" | "xlsx" | "json";
export type ExportRange = "all" | "year" | "90d" | "30d";

export const RANGE_LABELS: Record<ExportRange, string> = {
    all: t("All time"),
    year: t("This year"),
    "90d": t("Last 90 days"),
    "30d": t("Last 30 days"),
};

/** Where the range starts; null = all time. */
function rangeStart(range: ExportRange, now: Date): Date | null {
    if (range === "all") return null;
    return range === "year"
        ? new Date(now.getFullYear(), 0, 1)
        : new Date(now.getTime() - (range === "90d" ? 90 : 30) * 86_400_000);
}

/** The range as the local days the food export is asked for. */
export function exportDays(range: ExportRange, now = new Date()): { from: string; to: string } {
    const start = rangeStart(range, now);
    return { from: start ? localDate(start) : "1900-01-01", to: localDate(now) };
}

export function filterByRange(logs: LoggedWorkout[], range: ExportRange, now = new Date()): LoggedWorkout[] {
    const from = rangeStart(range, now);
    return from ? logs.filter(l => new Date(l.loggedAt) >= from) : logs;
}

/** Body log days in the export range. */
export function filterBodyByRange(entries: BodyEntry[], range: ExportRange, now = new Date()): BodyEntry[] {
    const from = rangeStart(range, now);
    if (!from) return entries;
    const fromDay = `${from.getFullYear()}-${pad(from.getMonth() + 1)}-${pad(from.getDate())}`;
    return entries.filter(e => e.date >= fromDay);
}

// ── Shared helpers ────────────────────────────────────────────────────────────

const pad = (n: number) => String(n).padStart(2, "0");
const localDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const localTime = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

function durationSeconds(raw: string | null): number | null {
    if (!raw) return null;
    const [h, m, s] = parseDuration(raw);
    return h * 3600 + m * 60 + s;
}

function toKm(distance: number | null, unit: string | null): number {
    if (distance == null) return 0;
    const u = (unit ?? "km").toLowerCase();
    return u === "miles" ? distance * 1.609344 : u === "meters" ? distance / 1000 : distance;
}

const round = (n: number, digits = 2) => Math.round(n * 10 ** digits) / 10 ** digits;

const sortedLogs = (logs: LoggedWorkout[]) =>
    [...logs].sort((a, b) => new Date(a.loggedAt).getTime() - new Date(b.loggedAt).getTime());

// ── Tabular (one row per set) ─────────────────────────────────────────────────

export const SET_COLUMNS = [
    "Date", "Time", "Workout", "Exercise", "Exercise type", "Target muscles",
    "Set", "Set type", "Reps", "Weight", "Weight unit", "RIR", "Volume (kg)",
    "Distance", "Distance unit", "Duration", "Duration (s)", "Gear", "Exercise note", "Workout note", "Kind", "Superset",
] as const;

export function setRows(logs: LoggedWorkout[], exercises: Record<string, Exercise>): CellValue[][] {
    const rows: CellValue[][] = [];
    for (const log of sortedLogs(logs)) {
        const when = new Date(log.loggedAt);
        for (const ex of [...log.exercises].sort((a, b) => a.order - b.order)) {
            const info = exercises[ex.exerciseId];
            const sets = [...ex.sets].sort((a, b) => a.order - b.order);
            const numbers = workingSetNumbers(sets);
            sets.forEach((s, i) => {
                const volume = s.reps != null && s.weight != null ? round(s.reps * totalKg(s)) : null;
                rows.push([
                    when, localTime(when), log.name,
                    info?.name ?? "Unknown exercise", info?.type ?? s.type, info?.targetMuscles.join(", ") ?? "",
                    s.marker === "WarmUp" ? "W" : numbers[i], markerLabel(s.marker),
                    s.reps, s.weight, s.weight != null ? s.weightUnit : null, s.rir, volume,
                    s.distance, s.distance != null ? s.distanceUnit : null,
                    s.duration, durationSeconds(s.duration),
                    (ex.gear ?? []).join(", "), ex.note ?? "", log.note ?? "", log.kind ?? "Workout", groupLabel(ex) ?? "",
                ]);
            });
        }
    }
    return rows;
}

export const WORKOUT_COLUMNS = [
    "Date", "Workout", "Exercises", "Sets", "Working sets", "Volume (kg)", "Distance (km)", "Duration (min)", "Note", "Kind",
] as const;

export function workoutRows(logs: LoggedWorkout[]): CellValue[][] {
    return sortedLogs(logs).map(log => {
        const sets = log.exercises.flatMap(e => e.sets);
        const volume = sets.reduce((n, s) => n + (s.reps ?? 0) * totalKg(s) * (s.marker === "WarmUp" ? 0 : 1), 0);
        const km = sets.reduce((n, s) => n + toKm(s.distance, s.distanceUnit), 0);
        const seconds = sets.reduce((n, s) => n + (durationSeconds(s.duration) ?? 0), 0);
        return [
            new Date(log.loggedAt), log.name, log.exercises.length, sets.length,
            sets.filter(s => s.marker !== "WarmUp").length,
            volume ? round(volume, 1) : null, km ? round(km) : null, seconds ? round(seconds / 60, 1) : null,
            log.note ?? "", log.kind ?? "Workout",
        ];
    });
}

export const BODY_COLUMNS = ["Date", "Weight (kg)", "Body fat (%)"] as const;

/** One row per body log day, oldest first. The date is a real date cell in Excel. */
export function bodyRows(entries: BodyEntry[]): CellValue[][] {
    return [...entries]
        .sort((a, b) => a.date.localeCompare(b.date))
        .map(e => [dayCell(e.date), e.weightKg, e.bodyFatPct]);
}

/** A "yyyy-MM-dd" day as a local date, so Excel shows that day. */
function dayCell(date: string): Date {
    const [y, m, d] = date.split("-").map(Number);
    return new Date(y!, m! - 1, d);
}

// ── Food ──────────────────────────────────────────────────────────────────────

// Names match MacroFactor's food log where the two overlap.
export const FOOD_COLUMNS = [
    "Date", "Time", "Food Name", "Brand", "Amount", "Serving Weight (g)",
    "Calories (kcal)", "Protein (g)", "Carbs (g)", "Fat (g)", "Fibre (g)", "Source",
] as const;

const foodSource = (e: { imported?: boolean; source?: string | null; foodId: string | null }) =>
    e.imported ? "Imported" : e.source ? e.source : e.foodId == null ? "Quick add" : "Logged";

/** One row per food entry, by date and time. */
export function foodRows(food: ExportFoodLogOutput): CellValue[][] {
    return food.days.flatMap(day => [...day.entries]
        .sort((a, b) => a.loggedAt.localeCompare(b.loggedAt))
        .map(e => [
            dayCell(day.date), localTime(new Date(e.loggedAt)), e.name, e.brand ?? "",
            describeAmount(e, { source: false }), e.grams,
            e.nutrients.kcal, e.nutrients.proteinG, e.nutrients.carbsG, e.nutrients.fatG, e.nutrients.fibreG, foodSource(e),
        ]));
}

export function nutritionDayColumns(expenditure: boolean): string[] {
    return [
        "Date", "Complete", "Calories (kcal)", "Protein (g)", "Carbs (g)", "Fat (g)",
        "Target calories (kcal)", "Target protein (g)", "Target carbs (g)", "Target fat (g)",
        ...(expenditure ? ["Expenditure (kcal)"] : []),
    ];
}

/** One row per day with food, targets or an estimate. A day without food has no totals, not zeros. */
export function nutritionDayRows({ days, expenditure }: ExportFoodLogOutput): CellValue[][] {
    return days.map(d => {
        const eaten = d.entries.length > 0;
        const { kcal, proteinG, carbsG, fatG } = d.totals;
        return [
            dayCell(d.date), eaten ? (d.status === "Complete" ? "Yes" : "No") : null,
            ...(eaten ? [kcal, proteinG, carbsG, fatG] : [null, null, null, null]),
            d.targets?.kcal, d.targets?.proteinG, d.targets?.carbsG, d.targets?.fatG,
            ...(expenditure ? [d.expenditureKcal] : []),
        ];
    });
}

// ── CSV ───────────────────────────────────────────────────────────────────────

function csvCell(v: CellValue): string {
    if (v === null || v === undefined) return "";
    if (v instanceof Date) return localDate(v);
    if (typeof v === "number") return String(v);
    // Neutralise spreadsheet formula injection in free-text fields.
    const text = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
    return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function buildCsv(logs: LoggedWorkout[], exercises: Record<string, Exercise>): Blob {
    const lines = [SET_COLUMNS as readonly CellValue[], ...setRows(logs, exercises)].map(r => r.map(csvCell).join(","));
    // BOM so Excel opens UTF-8 (accents, emoji in notes) correctly.
    return new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
}

// ── Excel ─────────────────────────────────────────────────────────────────────

export function buildWorkbook(
    logs: LoggedWorkout[], exercises: Record<string, Exercise>, body: BodyEntry[] = [], food?: ExportFoodLogOutput,
): Blob {
    return buildXlsx([
        {
            name: "Sets",
            rows: [[...SET_COLUMNS], ...setRows(logs, exercises)],
            widths: [11, 7, 24, 26, 12, 24, 5, 11, 6, 8, 7, 5, 11, 9, 9, 10, 11, 18, 30, 30, 9, 9],
        },
        {
            name: "Workouts",
            rows: [[...WORKOUT_COLUMNS], ...workoutRows(logs)],
            widths: [11, 26, 10, 6, 12, 12, 13, 14, 40, 9],
        },
        ...(body.length ? [{
            name: "Body",
            rows: [[...BODY_COLUMNS], ...bodyRows(body)],
            widths: [11, 12, 12],
        }] : []),
        ...(food?.days.length ? [{
            name: "Food",
            rows: [[...FOOD_COLUMNS], ...foodRows(food)],
            widths: [11, 7, 30, 18, 20, 16, 14, 11, 10, 9, 10, 10],
        }, {
            name: "Nutrition days",
            rows: [nutritionDayColumns(food.expenditure), ...nutritionDayRows(food)],
            widths: [11, 9, 14, 11, 10, 9, 20, 17, 16, 14, 18],
        }] : []),
    ]);
}

// ── JSON (full backup) ────────────────────────────────────────────────────────

export function buildJson(
    logs: LoggedWorkout[],
    templates: WorkoutTemplate[],
    exercises: Record<string, Exercise>,
    options: { includeGps: boolean; range: ExportRange; body?: BodyEntry[]; food?: ExportFoodLogOutput }
): Blob {
    const exerciseName = (id: string) => exercises[id]?.name ?? null;
    const payload = {
        app: "Bloom",
        schemaVersion: 1,
        exportedAt: new Date().toISOString(),
        range: options.range,
        workouts: sortedLogs(logs).map(l => ({
            id: l.id,
            loggedAt: l.loggedAt,
            name: l.name,
            note: l.note,
            kind: l.kind ?? "Workout",
            exercises: [...l.exercises].sort((a, b) => a.order - b.order).map(e => ({
                exerciseId: e.exerciseId,
                exerciseName: exerciseName(e.exerciseId),
                exerciseType: exercises[e.exerciseId]?.type ?? null,
                note: e.note ?? null,
                gear: e.gear ?? [],
                group: groupLabel(e),
                sets: [...e.sets].sort((a, b) => a.order - b.order).map(s => ({
                    order: s.order, type: s.type, marker: s.marker ?? null,
                    reps: s.reps, weight: s.weight, weightUnit: s.weightUnit, rir: s.rir,
                    distance: s.distance, distanceUnit: s.distanceUnit, duration: s.duration,
                })),
                ...(options.includeGps && e.gpxData ? { gpx: e.gpxData } : {}),
            })),
        })),
        templates: templatesPayload(templates, exercises),
        customExercises: Object.values(exercises).filter(e => e.isCustom),
        body: [...(options.body ?? [])]
            .sort((a, b) => a.date.localeCompare(b.date))
            .map(e => ({ date: e.date, weightKg: e.weightKg, bodyFatPct: e.bodyFatPct })),
        ...(options.food?.days.length ? {
            nutrition: {
                entries: options.food.days.flatMap(d => d.entries.map(entry => ({
                    date: d.date, loggedAt: entry.loggedAt, name: entry.name, brand: entry.brand,
                    amount: describeAmount(entry, { source: false }), grams: entry.grams,
                    kcal: entry.nutrients.kcal, proteinG: entry.nutrients.proteinG, carbsG: entry.nutrients.carbsG,
                    fatG: entry.nutrients.fatG, fibreG: entry.nutrients.fibreG ?? null, source: foodSource(entry),
                }))),
                days: options.food.days.map(d => ({
                    date: d.date, complete: d.entries.length > 0 ? d.status === "Complete" : null,
                    totals: d.entries.length > 0
                        ? { kcal: d.totals.kcal, proteinG: d.totals.proteinG, carbsG: d.totals.carbsG, fatG: d.totals.fatG }
                        : null,
                    targets: d.targets && { kcal: d.targets.kcal, proteinG: d.targets.proteinG, carbsG: d.targets.carbsG, fatG: d.targets.fatG },
                    ...(options.food!.expenditure ? { expenditureKcal: d.expenditureKcal } : {}),
                })),
            },
        } : {}),
    };
    return new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
}

function templatesPayload(templates: WorkoutTemplate[], exercises: Record<string, Exercise>) {
    return templates.map(t => ({
        id: t.id,
        name: t.name,
        exercises: [...t.exercises].sort((a, b) => a.order - b.order).map(e => ({
            exerciseId: e.exerciseId,
            exerciseName: exercises[e.exerciseId]?.name ?? null,
            note: e.note ?? null,
            gear: e.gear ?? [],
            group: groupLabel(e),
            sets: e.sets,
        })),
    }));
}

/**
 * Templates only, in the backup's JSON shape so the Import page reads it back.
 * Carries the custom exercises they use, so another account can recreate them.
 */
export function buildTemplatesJson(templates: WorkoutTemplate[], exercises: Record<string, Exercise>): Blob {
    const used = new Set(templates.flatMap(t => t.exercises.map(e => e.exerciseId)));
    const payload = {
        app: "Bloom",
        schemaVersion: 1,
        exportedAt: new Date().toISOString(),
        templates: templatesPayload(templates, exercises),
        customExercises: Object.values(exercises).filter(e => e.isCustom && used.has(e.id)),
    };
    return new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
}

export function templatesFilename(templates: WorkoutTemplate[], now = new Date()): string {
    const slug = templates.length === 1
        ? templates[0]!.name.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "template"
        : "templates";
    return `bloom-${slug}-${localDate(now)}.json`;
}

// ── Download ──────────────────────────────────────────────────────────────────

export function downloadBlob(blob: Blob, filename: string) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportFilename(format: ExportFormat, now = new Date()): string {
    return `bloom-${format === "json" ? "backup" : "logs"}-${localDate(now)}.${format}`;
}
