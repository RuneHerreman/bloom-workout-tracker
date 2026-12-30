// Reads the files Bloom exports (JSON backup, CSV, Excel) back into workouts,
// templates and custom exercises, and plans how they map onto this account.

import type { ExerciseType } from "../../types.ts";
import type { Exercise } from "../exercises/api.ts";
import type { ExerciseGroup } from "../../assets/js/data/apiShared.ts";
import type { LoggedExercise, LoggedSet, LoggedWorkout, SetMarker, WorkoutKind } from "../logbook/api.ts";
import type { PlannedSet, TemplateExercise, WorkoutTemplate } from "../templates/api.ts";
import { MARKERS } from "../logbook/logbookUtils.ts";
import { normalizeGroups, parseGroup } from "../../utils/exerciseGroups.ts";
import { SET_COLUMNS } from "./exportData.ts";
import { readXlsxSheet } from "./xlsxRead.ts";
import { isBodyTable, parseBodyJson, parseBodyTable, type BodyUnit, type ParsedBody } from "./bodyImport.ts";
import { readForeignTable } from "./foreignImport.ts";
import { dayOf, detectDateOrder, timeOf, type DateOrder } from "./dates.ts";
import { isMacroFactorTable, MACROFACTOR_EXPECTED, parseMacroFactor, type ParsedMacroFactor } from "./macroFactorImport.ts";
import {t} from "../../i18n/index.ts";

/** Example rows in the CSV layout. Exercise names should match ones in your account (or they're created as custom exercises). */
const EXAMPLE_ROWS: string[][] = [
    ["2026-11-02", "18:30", "Push", "Bench Press", "Strength", "Chest, Triceps", "1", "Warm-up", "10", "40", "Kg", "", "", "", "", "", "", "", "", "", "", ""],
    ["2026-11-02", "18:30", "Push", "Bench Press", "Strength", "Chest, Triceps", "1", "Working set", "6", "80", "Kg", "2", "", "", "", "", "", "", "Pause on the chest", "Felt strong", "", ""],
    ["2026-11-02", "18:30", "Push", "Bench Press", "Strength", "Chest, Triceps", "2", "Working set", "6", "80", "Kg", "1", "", "", "", "", "", "", "", "", "", ""],
    ["2026-11-04", "07:15", "Run", "Treadmill Run", "Cardio", "Quadriceps", "1", "Working set", "", "", "", "", "", "5", "Km", "00:27:30", "1650", "", "", "", "", ""],
];

/** Header plus example rows, for showing the CSV as a grid. */
export function exampleCsvGrid(): string[][] {
    return [[...SET_COLUMNS], ...EXAMPLE_ROWS];
}

/** The example file as text, exactly as it is in the downloaded file. */
export function exampleCsvText(): string {
    const cell = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
    return [[...SET_COLUMNS], ...EXAMPLE_ROWS].map(r => r.map(cell).join(",")).join("\n");
}

/** A minimal JSON file the importer accepts; ids are optional, exercises are matched by name. */
export function exampleJsonText(): string {
    return JSON.stringify({
        app: "Bloom",
        schemaVersion: 1,
        workouts: [{
            loggedAt: "2026-11-02T18:30:00",
            name: "Push",
            note: t("Felt strong"),
            exercises: [{
                exerciseName: "Bench Press",
                exerciseType: "Strength",
                note: t("Pause on the chest"),
                gear: [],
                sets: [
                    { type: "Strength", marker: "WarmUp", reps: 10, weight: 40, weightUnit: "Kg" },
                    { type: "Strength", reps: 6, weight: 80, weightUnit: "Kg", rir: 2 },
                ],
            }],
        }, {
            loggedAt: "2026-11-04T07:15:00",
            name: "Run",
            exercises: [{
                exerciseName: "Treadmill Run",
                exerciseType: "Cardio",
                sets: [{ type: "Cardio", distance: 5, distanceUnit: "Km", duration: "00:27:30" }],
            }],
        }],
    }, null, 2);
}

export function exampleBlob(kind: "csv" | "json"): Blob {
    // BOM so Excel opens the CSV as UTF-8.
    return kind === "csv"
        ? new Blob(["﻿" + exampleCsvText().replace(/\n/g, "\r\n")], { type: "text/csv;charset=utf-8" })
        : new Blob([exampleJsonText()], { type: "application/json" });
}

export type ImportFormat = "json" | "csv" | "xlsx";

export interface ParsedExerciseRef {
    /** Exercise id in the source account, when the file has one (Bloom JSON). */
    sourceId: string | null;
    name: string;
    type: ExerciseType | null;
    muscles: string[];
}

export interface ParsedWorkout {
    sourceId: string | null;
    name: string;
    loggedAt: Date;
    note: string | null;
    /** Absent in a file that doesn't say: a workout. */
    kind?: WorkoutKind;
    exercises: { ref: ParsedExerciseRef; note: string | null; gear: string[]; group: ExerciseGroup | null; gpx: string | null; sets: LoggedSet[] }[];
}

export interface ParsedTemplate {
    name: string;
    exercises: { ref: ParsedExerciseRef; note: string | null; gear: string[]; group: ExerciseGroup | null; sets: PlannedSet[] }[];
}

export interface ParsedFile {
    format: ImportFormat;
    fileName: string;
    workouts: ParsedWorkout[];
    templates: ParsedTemplate[];
    /** Custom exercise definitions shipped with the file (Bloom JSON). */
    customExercises: { sourceId: string | null; name: string; description: string; type: ExerciseType; targetMuscles: string[]; bodyweightShare?: number | null }[];
    /** Rows or entries that couldn't be read, with the reason. */
    warnings: string[];
    /**
     * How dates like 02/11/2026 were read. `ambiguous` when nothing in the file
     * decides it (no day above 12), so the person should be asked.
     */
    dateOrder: { used: DateOrder; ambiguous: boolean; sample?: string };
    /** The app the file came from, when it isn't a Bloom file. */
    source?: "Strong" | "Hevy" | "FitNotes";
    /** Columns with data that Bloom doesn't know, so nothing is dropped without saying so. */
    unusedColumns?: string[];
    /** Body log days (weight, body fat) in the file. */
    body: ParsedBody[];
    /**
     * How weights were read, when a body log or another app's export doesn't name its unit.
     * `ambiguous` when the header has no unit and the values could be kg or lb.
     */
    bodyUnit: { used: BodyUnit; ambiguous: boolean; median: number } | null;
    /** A MacroFactor export (#68): food log, weights and expenditure, imported on their own. */
    macroFactor?: ParsedMacroFactor;
}

export type { DateOrder };

/** `expect: "macrofactor"`: the file must be a MacroFactor export (the error then says what was expected). */
export interface ParseOptions { dateOrder?: DateOrder; bodyUnit?: BodyUnit; expect?: "macrofactor" }

export class ImportFileError extends Error {}

const TYPES: ExerciseType[] = ["Strength", "Cardio", "Plyometric"];
const asType = (v: unknown): ExerciseType | null =>
    TYPES.find(candidate => candidate.toLowerCase() === String(v ?? "").trim().toLowerCase()) ?? null;

const asNumber = (v: unknown): number | null => {
    if (v === null || v === undefined || v === "") return null;
    const n = typeof v === "number" ? v : Number(String(v).replace(",", "."));
    return Number.isFinite(n) ? n : null;
};

const pad = (n: number) => String(n).padStart(2, "0");

/**
 * Pulls a time out of an exercise name: a range like "17:00 - 21:00" / "17u-21u"
 * (end before start means past midnight), or a length like "90 min" / "1u30" / "2h".
 * Returns the name without it, the minutes, and the original text (kept as a note).
 */
export function splitTimeFromName(raw: string): { name: string; minutes: number | null; text: string | null } {
    const range = raw.match(/(\d{1,2})(?:[:.hu](\d{2}))?\s*[hu]?\s*(?:-|–|to|tot)\s*(\d{1,2})(?:[:.hu](\d{2}))?\s*[hu]?(?!\d)/i);
    if (range) {
        const start = Number(range[1]) * 60 + Number(range[2] ?? 0);
        const end = Number(range[3]) * 60 + Number(range[4] ?? 0);
        const minutes = (end - start + 24 * 60) % (24 * 60);
        // Only treat it as a clock range when both ends look like times of day.
        if (Number(range[1]) < 24 && Number(range[3]) < 24 && minutes > 0 && (range[2] || range[4] || /[hu]/i.test(range[0]))) {
            return { name: clean(raw.replace(range[0], "")), minutes, text: range[0].trim() };
        }
    }
    const length = raw.match(/(\d{1,3})\s*(?:min|mins|minutes|minuten|m)\b|(\d{1,2})\s*[hu](?:\s*(\d{2}))?\b/i);
    if (length) {
        const minutes = length[1] ? Number(length[1]) : Number(length[2]) * 60 + Number(length[3] ?? 0);
        if (minutes > 0) return { name: clean(raw.replace(length[0], "")), minutes, text: length[0].trim() };
    }
    return { name: raw, minutes: null, text: null };
}

/** Tidies a name after cutting a time out of it: spaces, and dangling "in", "van", dashes or brackets. */
const clean = (s: string) => s.replace(/[([]\s*[)\]]/g, "").replace(/\s{2,}/g, " ").replace(/[\s,–-]+$/, "").replace(/\s+(in|van|from|at|om)$/i, "").trim();
const hms = (seconds: number) => `${pad(Math.floor(seconds / 3600))}:${pad(Math.floor((seconds % 3600) / 60))}:${pad(Math.round(seconds % 60))}`;

function asWeightUnit(v: unknown): "Kg" | "Lbs" {
    return String(v ?? "").toLowerCase().startsWith("lb") ? "Lbs" : "Kg";
}

function asDistanceUnit(v: unknown): "Km" | "Miles" {
    return String(v ?? "").toLowerCase().startsWith("mi") ? "Miles" : "Km";
}

function asMarker(setType: unknown, setNumber: unknown): SetMarker | null {
    const label = String(setType ?? "").trim().toLowerCase();
    const found = MARKERS.find(m => m.value && (m.label.toLowerCase() === label || m.short.toLowerCase() === label || m.value.toLowerCase() === label));
    if (found?.value) return found.value;
    return String(setNumber ?? "").trim().toUpperCase() === "W" ? "WarmUp" : null;
}

// ── Entry point ───────────────────────────────────────────────────────────────

export async function parseImportFile(file: File, options: ParseOptions = {}): Promise<ParsedFile> {
    const ext = file.name.toLowerCase().split(".").pop();
    if (options.expect === "macrofactor") {
        if (ext !== "xlsx" && ext !== "csv") throw new ImportFileError(t("Choose the .xlsx file MacroFactor exported. {MACROFACTOR_EXPECTED}", { MACROFACTOR_EXPECTED }));
        const rows = ext === "csv" ? parseCsv(await file.text()) : await readXlsxSheet(await file.arrayBuffer(), "");
        if (!rows.length || !isMacroFactorTable(rows[0])) throw new ImportFileError(t("This isn't a MacroFactor export. {MACROFACTOR_EXPECTED}", { MACROFACTOR_EXPECTED }));
        return macroFactorFile(rows, ext, file.name, options);
    }
    if (ext === "json") return parseJson(await file.text(), file.name);
    if (ext === "csv") {
        const rows = parseCsv(await file.text());
        if (rows.length && isMacroFactorTable(rows[0])) return macroFactorFile(rows, "csv", file.name, options);
        return rows.length && !readForeignTable(rows) && isBodyTable(rows[0]) ? bodyFile(rows, "csv", file.name, options) : parseSets(rows, "csv", file.name, options);
    }
    if (ext === "xlsx") {
        const buf = await file.arrayBuffer();
        const sets = await readXlsxSheet(buf, "Sets", { fallback: false });
        if (!sets) {
            // Not a Bloom workbook: its first sheet is either a body log or sets in Bloom's columns.
            const first = await readXlsxSheet(buf, "", { fallback: true });
            if (first?.length && isMacroFactorTable(first[0])) return macroFactorFile(first, "xlsx", file.name, options);
            return first?.length && !readForeignTable(first) && isBodyTable(first[0]) ? bodyFile(first, "xlsx", file.name, options) : parseSets(first ?? [], "xlsx", file.name, options);
        }
        const parsed = parseTable(sets, "xlsx", file.name, options);
        const body = await readXlsxSheet(buf, "Body", { fallback: false });
        if (body?.length && isBodyTable(body[0])) {
            const b = parseBodyTable(body, { dateOrder: parsed.dateOrder.used, unit: "kg" });
            return { ...parsed, body: b.days, warnings: [...parsed.warnings, ...b.warnings.map(w => t("Body sheet, {value}{value2}", { value: w.charAt(0).toLowerCase(), value2: w.slice(1) }))] };
        }
        return parsed;
    }
    throw new ImportFileError(t("Choose a .json, .csv or .xlsx file."));
}

/** A MacroFactor export: nothing for the workout importer, everything for the food log. */
function macroFactorFile(rows: (string | number)[][], format: "csv" | "xlsx", fileName: string, options: ParseOptions): ParsedFile {
    const mf = parseMacroFactor(rows, { dateOrder: options.dateOrder });
    if (mf.food.length === 0 && mf.weights.length === 0 && mf.expenditure.length === 0) {
        throw new ImportFileError(t("This MacroFactor export has no days in it. Export a longer period and try again."));
    }
    return {
        format, fileName, workouts: [], templates: [], customExercises: [], warnings: mf.warnings,
        dateOrder: { used: options.dateOrder ?? "dmy", ambiguous: false }, body: [], bodyUnit: null, macroFactor: mf,
    };
}

/** A file that is only a body log (a scale or health app's export, or a weight spreadsheet). */
function bodyFile(rows: (string | number)[][], format: "csv" | "xlsx", fileName: string, options: ParseOptions): ParsedFile {
    const b = parseBodyTable(rows, { dateOrder: options.dateOrder, unit: options.bodyUnit });
    if (b.days.length === 0 && b.warnings.length === 0) throw new ImportFileError(t("No weigh-ins found in this file."));
    const warnings = [...b.warnings];
    if (b.sameDay) warnings.push(b.sameDay === 1 ? t("{count} extra reading on days that already had one: kept the earliest of each day.", { count: b.sameDay }) : t("{count} extra readings on days that already had one: kept the earliest of each day.", { count: b.sameDay }));
    return {
        format, fileName, workouts: [], templates: [], customExercises: [], warnings,
        dateOrder: b.dateOrder, body: b.days, bodyUnit: b.unit,
    };
}

// ── JSON (Bloom backup) ───────────────────────────────────────────────────────

interface JsonSet {
    order?: number; type?: string; marker?: SetMarker | null; reps?: number | null; weight?: number | null;
    weightUnit?: string | null; rir?: number | null; distance?: number | null; distanceUnit?: string | null; duration?: string | null;
}

/** Only the everyday tag is worth keeping: anything else is a workout, as it is without one. */
const asKind = (raw: string | undefined): { kind?: WorkoutKind } => (raw?.trim().toLowerCase() === "everyday" ? { kind: "Everyday" } : {});

function parseJson(text: string, fileName: string): ParsedFile {
    let data: {
        app?: string;
        workouts?: {
            id?: string; loggedAt?: string; name?: string; note?: string | null; kind?: string;
            exercises?: { exerciseId?: string; exerciseName?: string | null; exerciseType?: string | null; note?: string | null; gear?: string[]; group?: unknown; gpx?: string; sets?: JsonSet[] }[];
        }[];
        templates?: { name?: string; exercises?: { exerciseId?: string; exerciseName?: string | null; note?: string | null; gear?: string[]; group?: unknown; sets?: JsonSet[] }[] }[];
        customExercises?: { id?: string; name?: string; description?: string; type?: string; targetMuscles?: string[]; bodyweightShare?: number | null }[];
        body?: unknown;
    };
    try {
        data = JSON.parse(text);
    } catch {
        throw new ImportFileError(t("This file isn't valid JSON."));
    }
    if (!data || typeof data !== "object" || (!Array.isArray(data.workouts) && !Array.isArray(data.templates) && !Array.isArray(data.body))) {
        throw new ImportFileError(t("This doesn't look like a Bloom backup: no workouts, templates or body log in it."));
    }

    const bodyParse = parseBodyJson(data.body);
    const warnings: string[] = [...bodyParse.warnings];
    const customs = (data.customExercises ?? []).flatMap(c => {
        const type = asType(c.type);
        if (!c.name || !type) return [];
        return [{ sourceId: c.id ?? null, name: c.name, description: c.description || t("Imported custom exercise"), type, targetMuscles: c.targetMuscles ?? [], bodyweightShare: c.bodyweightShare ?? null }];
    });
    const customById = new Map(customs.map(c => [c.sourceId, c]));
    const ref = (id: string | undefined, name: string | null | undefined, type: string | null | undefined): ParsedExerciseRef => {
        const custom = id ? customById.get(id) : undefined;
        return {
            sourceId: id ?? null,
            name: name ?? custom?.name ?? t("Unknown exercise"),
            type: asType(type) ?? custom?.type ?? null,
            muscles: custom?.targetMuscles ?? [],
        };
    };
    const toSet = (s: JsonSet, i: number, fallback: ExerciseType | null): LoggedSet => ({
        type: asType(s.type) ?? fallback ?? "Strength",
        order: s.order ?? i,
        reps: s.reps ?? null,
        weight: s.weight ?? null,
        weightUnit: s.weight != null ? asWeightUnit(s.weightUnit) : null,
        rir: s.rir ?? null,
        distance: s.distance ?? null,
        distanceUnit: s.distance != null ? asDistanceUnit(s.distanceUnit) : null,
        duration: s.duration ?? null,
        marker: s.marker ?? null,
    } as LoggedSet);

    const workouts: ParsedWorkout[] = [];
    (data.workouts ?? []).forEach((w, i) => {
        const at = w.loggedAt ? new Date(w.loggedAt) : null;
        if (!at || Number.isNaN(at.getTime()) || !w.name) {
            warnings.push(t("Workout {value}: missing a name or date, skipped.", { value: i + 1 }));
            return;
        }
        workouts.push({
            sourceId: w.id ?? null,
            name: w.name,
            loggedAt: at,
            note: w.note ?? null,
            ...asKind(w.kind),
            exercises: normalizeGroups((w.exercises ?? []).map(e => {
                const named = splitTimeFromName(e.exerciseName ?? "");
                const r = ref(e.exerciseId, named.name || e.exerciseName, e.exerciseType);
                const sets = (e.sets ?? []).map((s, j) => toSet(s, j, r.type));
                // A time in the name fills cardio sets that have no duration.
                const withTime = named.minutes
                    ? sets.map(s => (s.type === "Cardio" && !s.duration ? { ...s, duration: hms(named.minutes! * 60) } : s))
                    : sets;
                return { ref: r, note: [e.note, named.text].filter(Boolean).join(" · ") || null, gear: e.gear ?? [], group: parseGroup(e.group), gpx: e.gpx ?? null, sets: withTime };
            })),
        });
    });

    const templates: ParsedTemplate[] = (data.templates ?? []).filter(candidate => candidate.name).map(candidate => ({
        name: candidate.name!,
        exercises: normalizeGroups((candidate.exercises ?? []).map(e => {
            const r = ref(e.exerciseId, e.exerciseName, null);
            return {
                ref: { ...r, type: r.type ?? asType(e.sets?.[0]?.type) },
                note: e.note ?? null,
                gear: e.gear ?? [],
                group: parseGroup(e.group),
                sets: (e.sets ?? []).map((s, j) => ({
                    type: asType(s.type) ?? "Strength", order: s.order ?? j, reps: s.reps ?? null,
                    duration: s.duration ?? null, distance: s.distance ?? null, distanceUnit: s.distance != null ? asDistanceUnit(s.distanceUnit) : null,
                    rir: s.rir ?? null,
                } as PlannedSet)),
            };
        })),
    }));

    return {
        format: "json", fileName, workouts, templates, customExercises: customs, warnings,
        dateOrder: { used: "dmy", ambiguous: false }, body: bodyParse.days, bodyUnit: null,
    };
}

// ── CSV / Excel (one row per set) ─────────────────────────────────────────────

/** RFC 4180 CSV: quoted fields, doubled quotes, CRLF, BOM. Semicolons work too: Strong on Android and Excel in much of Europe write them. */
export function parseCsv(text: string): string[][] {
    const rows: string[][] = [];
    let row: string[] = [], field = "", quoted = false;
    const src = text.replace(new RegExp("^\uFEFF"), "");
    const firstLine = src.slice(0, src.search(/[\r\n]|$/));
    const separator = firstLine.split(";").length > firstLine.split(",").length ? ";" : ",";
    for (let i = 0; i < src.length; i++) {
        const c = src[i];
        if (quoted) {
            if (c === '"' && src[i + 1] === '"') { field += '"'; i++; }
            else if (c === '"') quoted = false;
            else field += c;
        } else if (c === '"') quoted = true;
        else if (c === separator) { row.push(field); field = ""; }
        else if (c === "\n" || c === "\r") {
            if (c === "\r" && src[i + 1] === "\n") i++;
            row.push(field); rows.push(row); row = []; field = "";
        } else field += c;
    }
    if (field !== "" || row.length) { row.push(field); rows.push(row); }
    return rows.filter(r => r.some(v => v.trim() !== ""));
}

/** The export prefixes text starting with = + - @ with a quote so spreadsheets don't run it; undo that. */
const unguard = (v: string) => (/^'[=+\-@\t\r]/.test(v) ? v.slice(1) : v);

/**
 * Sets the server would reject, per workout, so the review step can list them
 * before importing: Strength and Plyometric need reps (1+) and a weight (0+).
 * Cardio sets can have a distance, a duration, both or neither.
 */
export function workoutProblems(w: ParsedWorkout, isBodyweight: (exerciseName: string) => boolean = () => false): string[] {
    const problems = new Set<string>();
    if (w.exercises.length === 0) problems.add(t("has no exercises"));
    for (const e of w.exercises) {
        if (e.sets.length === 0) problems.add(t("{name} has no sets", { name: e.ref.name }));
        for (const s of e.sets) {
            if (s.type !== "Cardio") {
                if (!(s.reps && s.reps >= 1)) problems.add(t("{name}: a set has no reps", { name: e.ref.name }));
                if (s.weight == null || (s.weight < 0 && !isBodyweight(e.ref.name))) problems.add(t("{name}: a set has no weight (use 0 for bodyweight)", { name: e.ref.name }));
            }
        }
    }
    return [...problems];
}

/** Sets in a table: Bloom's columns, or an export of Strong, Hevy or FitNotes. */
function parseSets(rows: (string | number)[][], format: "csv" | "xlsx", fileName: string, options: ParseOptions): ParsedFile {
    const foreign = readForeignTable(rows, options.bodyUnit);
    return foreign
        ? { ...parseTable(foreign.rows, format, fileName, options), source: foreign.app, bodyUnit: foreign.unit, unusedColumns: [] }
        : parseTable(rows, format, fileName, options);
}

/** "Weight (kg)", "weight_lbs", "Distance km": the column and the unit its name carries. */
function columnWithUnit(header: string[], name: string, units: string): { index: number; unit: string | null } {
    const exact = header.indexOf(name);
    if (exact >= 0) return { index: exact, unit: null };
    const pattern = new RegExp(`^${name}[\\s_]*[(\\[]?(${units})[)\\]]?$`);
    const index = header.findIndex(h => pattern.test(h));
    return { index, unit: index >= 0 ? pattern.exec(header[index])![1] : null };
}

function parseTable(rows: (string | number)[][], format: "csv" | "xlsx", fileName: string, options: ParseOptions = {}): ParsedFile {
    if (rows.length === 0) throw new ImportFileError(t("The file is empty."));
    const header = rows[0].map(h => String(h).trim().toLowerCase());
    const col = (name: (typeof SET_COLUMNS)[number]) => header.indexOf(name.toLowerCase());
    const weightCol = columnWithUnit(header, "weight", "kgs?|lbs?|pounds?");
    const distanceCol = columnWithUnit(header, "distance", "km|mi|miles?");
    const idx = {
        date: col("Date"), time: col("Time"), workout: col("Workout"), exercise: col("Exercise"),
        type: col("Exercise type"), muscles: col("Target muscles"), set: col("Set"), setType: col("Set type"),
        reps: col("Reps"), weight: weightCol.index, weightUnit: col("Weight unit"), rir: col("RIR"),
        distance: distanceCol.index, distanceUnit: col("Distance unit"), duration: col("Duration"), durationS: col("Duration (s)"),
        gear: col("Gear"), exNote: col("Exercise note"), workoutNote: col("Workout note"), kind: col("Kind"), group: col("Superset"),
    };
    if (idx.date < 0 || idx.workout < 0 || idx.exercise < 0) {
        const found = rows[0].map(h => String(h).trim()).filter(Boolean).slice(0, 6).join(", ");
        throw new ImportFileError(t("Bloom needs the columns Date, Workout and Exercise{value}. This file has: {value2}.", { value: format === "xlsx" ? t(" (on the “Sets” sheet)") : "", value2: found || t("no column names") }));
    }

    // Volume is worked out from reps and weight; every other unknown column with data is named in the review.
    const known = new Set(Object.values(idx));
    const unusedColumns = rows[0].map(h => String(h).trim())
        .filter((h, i) => h && !known.has(i) && h.toLowerCase() !== "volume (kg)" && rows.some((r, n) => n > 0 && String(r[i] ?? "").trim() !== ""));

    const warnings: string[] = [];
    const workouts: ParsedWorkout[] = [];
    const byKey = new Map<string, ParsedWorkout>();
    const get = (r: (string | number)[], i: number) => (i >= 0 ? r[i] ?? "" : "");
    const text = (r: (string | number)[], i: number) => unguard(String(get(r, i)).trim());

    const detected = detectDateOrder(rows.slice(1).map(r => get(r, idx.date)));
    const order: DateOrder = options.dateOrder ?? detected.order ?? "dmy";
    const dateOrder = { used: order, ambiguous: detected.slashDates && detected.order === null, sample: detected.sample };

    rows.slice(1).forEach((r, n) => {
        const line = n + 2;
        const day = dayOf(get(r, idx.date), order);
        const workoutName = text(r, idx.workout);
        // "Indoor Snowboard 17:00 - 21:00": the time goes into the duration, the rest is the exercise.
        const named = splitTimeFromName(text(r, idx.exercise));
        const exerciseName = named.name;
        if (!day || !workoutName || !exerciseName) {
            warnings.push(t("Row {line}: missing a date, workout or exercise, skipped.", { line }));
            return;
        }
        const [h, m] = timeOf(get(r, idx.time));
        const loggedAt = new Date(day.getFullYear(), day.getMonth(), day.getDate(), h, m);
        const key = `${loggedAt.getTime()}|${workoutName}`;
        let workout = byKey.get(key);
        if (!workout) {
            workout = { sourceId: null, name: workoutName, loggedAt, note: text(r, idx.workoutNote) || null, ...asKind(text(r, idx.kind)), exercises: [] };
            byKey.set(key, workout);
            workouts.push(workout);
        }

        // Consecutive rows of the same exercise are one exercise entry (the same exercise twice in a superset is two).
        const group = parseGroup(text(r, idx.group));
        let entry = workout.exercises.at(-1);
        if (!entry || entry.ref.name !== exerciseName || entry.group?.position !== group?.position) {
            entry = {
                ref: {
                    sourceId: null,
                    name: exerciseName,
                    type: asType(text(r, idx.type)),
                    muscles: text(r, idx.muscles).split(",").map(s => s.trim()).filter(Boolean),
                },
                note: [text(r, idx.exNote), named.text].filter(Boolean).join(" · ") || null,
                gear: text(r, idx.gear).split(",").map(s => s.trim()).filter(Boolean),
                group,
                gpx: null,
                sets: [],
            };
            workout.exercises.push(entry);
        }

        const distance = asNumber(get(r, idx.distance));
        const seconds = asNumber(get(r, idx.durationS));
        const rawDuration = text(r, idx.duration);
        const duration = /^\d+:\d{2}(:\d{2})?$/.test(rawDuration)
            ? (rawDuration.split(":").length === 2 ? `00:${rawDuration}` : rawDuration).padStart(8, "0")
            : seconds != null ? hms(seconds)
            : named.minutes ? hms(named.minutes * 60) : null;
        const weight = asNumber(get(r, idx.weight));
        const type = entry.ref.type ?? (distance != null || duration ? "Cardio" : "Strength");
        entry.sets.push({
            type,
            order: entry.sets.length,
            reps: asNumber(get(r, idx.reps)),
            weight,
            weightUnit: weight != null ? asWeightUnit(get(r, idx.weightUnit) || weightCol.unit) : null,
            rir: asNumber(get(r, idx.rir)),
            distance,
            distanceUnit: distance != null ? asDistanceUnit(get(r, idx.distanceUnit) || distanceCol.unit) : null,
            duration,
            marker: asMarker(get(r, idx.setType), get(r, idx.set)),
        } as LoggedSet);
    });

    for (const w of workouts) w.exercises = normalizeGroups(w.exercises);

    return { format, fileName, workouts, templates: [], customExercises: [], warnings, unusedColumns, dateOrder, body: [], bodyUnit: null };
}

// ── Plan: match against this account ──────────────────────────────────────────

export interface ImportPlan {
    /** Source exercise (by lower-cased name) → existing exercise, or a custom one to create. */
    exercises: Map<string, { existing: Exercise } | { create: { name: string; description: string; type: ExerciseType; targetMuscles: string[]; bodyweightShare?: number | null } }>;
    newWorkouts: ParsedWorkout[];
    duplicateWorkouts: number;
    newTemplates: ParsedTemplate[];
    existingTemplates: number;
    range: { from: Date; to: Date } | null;
}

const exerciseKey = (ref: ParsedExerciseRef) => ref.name.trim().toLowerCase();
const workoutKey = (name: string, at: Date) => `${Math.floor(at.getTime() / 60_000)}|${name.trim().toLowerCase()}`;

/**
 * Works out what an import would do: which exercises match ones you have (by id,
 * then by name), which must be created as custom exercises, and which workouts
 * and templates you already have. The server makes the final duplicate check.
 */
export function planImport(file: ParsedFile, catalog: Exercise[], logs: LoggedWorkout[], templates: WorkoutTemplate[]): ImportPlan {
    const byId = new Map(catalog.map(e => [e.id, e]));
    const byName = new Map(catalog.map(e => [e.name.trim().toLowerCase(), e]));
    const customByName = new Map(file.customExercises.map(c => [c.name.trim().toLowerCase(), c]));

    const exercises: ImportPlan["exercises"] = new Map();
    const refs = [
        ...file.workouts.flatMap(w => w.exercises.map(e => ({ ref: e.ref, setType: e.sets[0]?.type ?? null }))),
        ...file.templates.flatMap(candidate => candidate.exercises.map(e => ({ ref: e.ref, setType: e.sets[0]?.type ?? null }))),
    ];
    for (const { ref, setType } of refs) {
        const key = exerciseKey(ref);
        if (exercises.has(key)) continue;
        const existing = (ref.sourceId ? byId.get(ref.sourceId) : undefined) ?? byName.get(key);
        if (existing) { exercises.set(key, { existing }); continue; }
        const def = customByName.get(key);
        exercises.set(key, {
            create: {
                name: ref.name.trim(),
                description: def?.description || t("Imported from {fileName}", { fileName: file.fileName }),
                type: def?.type ?? ref.type ?? (setType as ExerciseType | null) ?? "Strength",
                targetMuscles: def?.targetMuscles ?? ref.muscles,
                ...(def?.bodyweightShare ? { bodyweightShare: def.bodyweightShare } : {}),
            },
        });
    }

    const have = new Set(logs.map(l => workoutKey(l.name, new Date(l.loggedAt))));
    const haveIds = new Set(logs.map(l => l.id));
    const newWorkouts: ParsedWorkout[] = [];
    let duplicateWorkouts = 0;
    for (const w of file.workouts) {
        const key = workoutKey(w.name, w.loggedAt);
        if (have.has(key) || (w.sourceId && haveIds.has(w.sourceId))) { duplicateWorkouts++; continue; }
        newWorkouts.push(w);
    }

    const templateNames = new Set(templates.map(candidate => candidate.name.trim().toLowerCase()));
    const newTemplates = file.templates.filter(candidate => !templateNames.has(candidate.name.trim().toLowerCase()));

    const times = file.workouts.map(w => w.loggedAt.getTime());
    return {
        exercises,
        newWorkouts,
        duplicateWorkouts,
        newTemplates,
        existingTemplates: file.templates.length - newTemplates.length,
        range: times.length ? { from: new Date(Math.min(...times)), to: new Date(Math.max(...times)) } : null,
    };
}

/** Turns planned workouts into API bodies once every exercise has an id. */
export function toImportBodies(workouts: ParsedWorkout[], idFor: (ref: ParsedExerciseRef) => string) {
    return workouts.map(w => ({
        name: w.name,
        loggedAt: w.loggedAt.toISOString(),
        note: w.note,
        sourceId: w.sourceId,
        ...(w.kind ? { kind: w.kind } : {}),
        exercises: w.exercises.map((e, i): LoggedExercise => ({
            exerciseId: idFor(e.ref),
            order: i,
            note: e.note,
            gear: e.gear,
            group: e.group,
            gpxData: e.gpx,
            sets: e.sets,
        })),
    }));
}

export function toTemplateExercises(candidate: ParsedTemplate, idFor: (ref: ParsedExerciseRef) => string): TemplateExercise[] {
    return candidate.exercises.map((e, i) => ({ exerciseId: idFor(e.ref), order: i, note: e.note, gear: e.gear, group: e.group, sets: e.sets }));
}

// ── Exercise matching helpers (names only; ids are never needed) ──────────────

/** What to do with one exercise name from the file. */
export type Decision =
    | { kind: "existing"; exerciseId: string | null }
    | { kind: "create"; name: string; type: ExerciseType; muscles: string[]; bodyweightShare?: number | null }
    /** Leave this exercise out (e.g. a placeholder like "CANT REMEMBER"). */
    | { kind: "skip" };

/**
 * Words people write for the same thing, mapped to the words Bloom's exercise
 * names use: abbreviations, spelling variants, plurals and common Dutch terms.
 * A value can be several words ("bankdrukken" → "bench press").
 */
const ALIASES: Record<string, string> = {
    // Equipment and abbreviations
    db: "dumbbell", dbs: "dumbbell", dumbell: "dumbbell", dumbbells: "dumbbell", dumbel: "dumbbell", halter: "dumbbell", halters: "dumbbell",
    bb: "barbell", barbells: "barbell", stang: "barbell", kb: "kettlebell", kettlebells: "kettlebell",
    bw: "bodyweight", kabel: "cable", machine: "machine", toestel: "machine", smith: "smith machine",
    ohp: "overhead press", rdl: "romanian deadlift", rdls: "romanian deadlift", sldl: "stiff leg deadlift", hspu: "handstand push up",
    flye: "fly", flyes: "fly", flys: "fly", flies: "fly",
    pullup: "pull up", pullups: "pull up", chinup: "chin up", chinups: "chin up", pushup: "push up", pushups: "push up",
    situp: "sit up", situps: "sit up", pulldown: "pulldown", pulldowns: "pulldown",
    tricep: "tricep", triceps: "tricep", bicep: "bicep", biceps: "bicep", ab: "crunch", abs: "crunch", crunches: "crunch",
    // Cardio
    jog: "run", jogging: "run", joggen: "run", jogger: "run", running: "run", runs: "run", hardlopen: "run", lopen: "run", loop: "run", rennen: "run",
    bike: "cycling", biking: "cycling", cycle: "cycling", fietsen: "cycling", fiets: "cycling", wielrennen: "road cycling", spinning: "indoor cycling", spinnen: "indoor cycling",
    walk: "walking", walks: "walking", wandelen: "walking", wandeling: "walking", stappen: "walking", tredmill: "treadmill", loopband: "treadmill",
    swim: "swimming", zwemmen: "swimming", roeien: "rowing", roeimachine: "rowing machine", crosstrainer: "elliptical",
    boulderen: "bouldering", klimmen: "climbing", snowboard: "snowboarding", snowboarden: "snowboarding", skien: "skiing", ski: "skiing",
    schaatsen: "ice skating", touwtjespringen: "jump rope", springtouw: "jump rope", voetbal: "soccer", dansen: "dance", traplopen: "stair climber",
    // Dutch strength terms
    bankdrukken: "bench press", schouderdrukken: "shoulder press", schouderpers: "shoulder press", beenpers: "leg press",
    optrekken: "pull up", opdrukken: "push up", kniebuiging: "squat", kniebuigingen: "squat", squatten: "squat",
    buikspieren: "crunch", buikspier: "crunch", kuiten: "calf raise", kuitheffen: "calf raise", kuitheffingen: "calf raise",
    zijheffing: "lateral raise", zijheffingen: "lateral raise", beenstrekken: "leg extension", beenkrul: "leg curl",
    plankje: "plank", dippen: "dip", heupstoot: "hip thrust", hipthrust: "hip thrust",
};

/** Plurals to singular: "presses" → "press", "rows" → "row" (leaves "press", "biceps" alias first). */
function singular(candidate: string): string {
    if (candidate.length > 4 && /(ss|sh|ch|x|z)es$/.test(candidate)) return candidate.slice(0, -2);
    if (candidate.length > 3 && candidate.endsWith("s") && !candidate.endsWith("ss")) return candidate.slice(0, -1);
    return candidate;
}

function tokens(name: string): string[] {
    return name.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().split(" ").filter(Boolean)
        .flatMap(candidate => (ALIASES[candidate] ?? singular(candidate)).split(" "));
}

/** For a one-word name ("Run"), the usual exercise wins ties over variants (Treadmill Run, Interval Run…). */
const USUAL = new Set(["outdoor run", "walking", "cycling", "swimming", "rowing machine", "squat", "deadlift", "bench press", "crunch", "plank", "push up", "pull up", "dip", "lunge", "shrug"]);

function editDistance(a: string, b: string): number {
    const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
        let diag = prev[0];
        prev[0] = i;
        for (let j = 1; j <= b.length; j++) {
            const up = prev[j];
            prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
            diag = up;
        }
    }
    return prev[b.length];
}

/** 0–1: how alike two exercise names are (typos, word order, "DB" for dumbbell, extra words). */
export function nameSimilarity(a: string, b: string): number {
    const ta = tokens(a), tb = tokens(b);
    if (!ta.length || !tb.length) return 0;
    const ca = ta.join(""), cb = tb.join("");
    if (ca === cb) return 1;
    const sa = new Set(ta), sb = new Set(tb);
    const shared = [...sa].filter(candidate => sb.has(candidate)).length;
    const jaccard = shared / new Set([...sa, ...sb]).size;
    const ratio = 1 - editDistance(ca, cb) / Math.max(ca.length, cb.length);
    // One name contained in the other ("cable fly" in "cable reverse fly") is worth suggesting, not pre-selecting.
    const subset = Math.min(sa.size, sb.size) >= 2 && (shared === sa.size || shared === sb.size) ? 0.72 : 0;
    // A one-word name inside a longer one ("run" in "Treadmill Run"): a suggestion, shorter and usual names first.
    const single = sa.size === 1 && shared === 1
        ? 0.68 - 0.03 * (sb.size - 1) + (USUAL.has(tb.join(" ")) ? 0.04 : 0)
        : 0;
    return Math.max(ratio, jaccard * 0.95, subset, single);
}

/** Your exercises, most similar to `query` first (all of them, so the picker can list the rest). */
export function rankExercises(query: string, catalog: Exercise[]): { exercise: Exercise; score: number }[] {
    return catalog.map(exercise => ({ exercise, score: nameSimilarity(query, exercise.name) })).sort((x, y) => y.score - x.score || x.exercise.name.localeCompare(y.exercise.name));
}

/** How often each exercise name is used in what would be imported. */
export function exerciseUsage(workouts: ParsedWorkout[], templates: ParsedTemplate[]): Map<string, { name: string; sets: number; workouts: number; templates: number; type: ExerciseType | null; muscles: string[] }> {
    const usage = new Map<string, { name: string; sets: number; workouts: number; templates: number; type: ExerciseType | null; muscles: string[] }>();
    const touch = (ref: ParsedExerciseRef, sets: number, kind: "workouts" | "templates") => {
        const key = ref.name.trim().toLowerCase();
        const u = usage.get(key) ?? { name: ref.name.trim(), sets: 0, workouts: 0, templates: 0, type: ref.type, muscles: ref.muscles };
        u.sets += sets;
        u[kind] += 1;
        usage.set(key, u);
    };
    for (const w of workouts) for (const e of w.exercises) touch(e.ref, e.sets.length, "workouts");
    for (const candidate of templates) for (const e of candidate.exercises) touch(e.ref, e.sets.length, "templates");
    return usage;
}
