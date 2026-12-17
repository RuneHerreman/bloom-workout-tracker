// Workout exports of other apps, rewritten as rows in Bloom's own columns so the one table parser reads them all.
// Strong has two layouts: iOS (comma, no units in the header) and Android (semicolon, units in the header).
// FitNotes names no workouts and no time of day, and its "Time" column is how long a set took.

import type { BodyUnit } from "./bodyImport.ts";

type Cell = string | number;

export interface ForeignTable {
    app: "Strong" | "Hevy" | "FitNotes";
    /** A header and rows in Bloom's columns. */
    rows: Cell[][];
    /** Strong on iOS (and some FitNotes files) doesn't say whether its numbers are kg or lb: `median` is a typical one, to ask about. */
    unit: { used: BodyUnit; ambiguous: boolean; median: number };
}

const HEADER = ["Date", "Time", "Workout", "Exercise", "Set type", "Reps", "Weight", "Weight unit", "RIR", "Distance", "Distance unit", "Duration (s)", "Exercise note", "Workout note", "Superset"];

const num = (v: Cell | undefined): number | null => {
    if (v === undefined || v === "") return null;
    const n = typeof v === "number" ? v : Number(v.trim().replace(",", "."));
    return Number.isFinite(n) ? n : null;
};
/** Both apps write 0 for "not measured" in distances and durations. */
const positive = (v: Cell | undefined) => { const n = num(v); return n && n > 0 ? n : null; };
/** RPE 8 is 2 reps left. Bloom counts whole reps, so 8.5 becomes 1 (the harder of the two). */
const rirFromRpe = (v: Cell | undefined) => { const n = positive(v); return n && n <= 10 ? Math.floor(10 - n) : ""; };

function median(values: number[]): number {
    const s = [...values].sort((a, b) => a - b);
    return s.length ? s[Math.floor(s.length / 2)] : 0;
}

/** "2024-03-02 18:00:00" and "28 Mar 2025, 17:29" into a day Bloom reads and a time. */
function splitDateTime(v: Cell | undefined): [Cell, string] {
    const text = String(v ?? "").trim();
    const time = /(\d{1,2}:\d{2})/.exec(text)?.[1] ?? "";
    const named = /^(\d{1,2}) ([A-Za-z]{3})[a-z]* (\d{4})/.exec(text);
    if (named) {
        const month = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"].indexOf(named[2].toLowerCase()) + 1;
        if (month) return [`${named[3]}-${String(month).padStart(2, "0")}-${named[1].padStart(2, "0")}`, time];
    }
    return [text.split(/[ T]/)[0] ?? "", time];
}

/** The file as Bloom rows when the header is Strong's, Hevy's or FitNotes', else null. `unit` answers the kg or lb question. */
export function readForeignTable(table: Cell[][], unit?: BodyUnit): ForeignTable | null {
    const header = (table[0] ?? []).map(h => String(h).trim().toLowerCase());
    const has = (...names: string[]) => names.every(n => header.includes(n));
    if (has("title", "start_time", "exercise_title")) return readHevy(table, header);
    if (has("date", "workout name", "exercise name", "set order")) return readStrong(table, header, unit);
    if (has("date", "exercise", "category", "reps", "distance unit", "time")) return readFitNotes(table, header, unit);
    return null;
}

function readHevy(table: Cell[][], header: string[]): ForeignTable {
    const at = (r: Cell[], name: string) => r[header.indexOf(name)];
    const pounds = header.includes("weight_lbs");
    const miles = header.includes("distance_miles");
    const types: Record<string, string> = { warmup: "Warm-up", dropset: "Drop set", failure: "Failure" };
    // Superset ids are numbers per workout: each becomes a letter, each exercise in it a position.
    const groups = new Map<string, string[]>();
    const rows = table.slice(1).map(r => {
        const [day, time] = splitDateTime(at(r, "start_time"));
        const exercise = String(at(r, "exercise_title") ?? "");
        const id = String(at(r, "superset_id") ?? "").trim();
        let superset = "";
        if (id !== "") {
            const key = `${at(r, "start_time")}|${id}`;
            const members = groups.get(key) ?? [];
            if (!members.includes(exercise)) members.push(exercise);
            groups.set(key, members);
            superset = `${String.fromCharCode(65 + (Number(id) || 0) % 26)}${members.indexOf(exercise) + 1}`;
        }
        const reps = positive(at(r, "reps"));
        return [
            day, time, at(r, "title") ?? "", exercise, types[String(at(r, "set_type") ?? "").toLowerCase()] ?? "",
            reps ?? "", num(at(r, pounds ? "weight_lbs" : "weight_kg")) ?? (reps ? 0 : ""), pounds ? "Lbs" : "Kg", rirFromRpe(at(r, "rpe")),
            reps ? "" : positive(at(r, miles ? "distance_miles" : "distance_km")) ?? "", miles ? "Miles" : "Km",
            reps ? "" : positive(at(r, "duration_seconds")) ?? "", at(r, "exercise_notes") ?? "", at(r, "description") ?? "", superset,
        ];
    });
    return { app: "Hevy", rows: [HEADER, ...rows], unit: { used: pounds ? "lb" : "kg", ambiguous: false, median: 0 } };
}

function readStrong(table: Cell[][], header: string[], asked?: BodyUnit): ForeignTable {
    const find = (start: string) => header.findIndex(h => h === start || h.startsWith(`${start} (`));
    const weightCol = find("weight"), distanceCol = find("distance");
    const named = /\((kgs?|lbs?)\)/.exec(header[weightCol] ?? "")?.[1];
    const headerUnit: BodyUnit | null = named ? (named.startsWith("k") ? "kg" : "lb") : null;
    const unit = headerUnit ?? asked ?? "kg";
    const metres = /\((m|meters|metres)\)/.test(header[distanceCol] ?? "");
    const at = (r: Cell[], i: number) => (i >= 0 ? r[i] : undefined);
    const cols = {
        date: header.indexOf("date"), workout: header.indexOf("workout name"), exercise: header.indexOf("exercise name"), order: header.indexOf("set order"),
        reps: find("reps"), seconds: find("seconds"), rpe: header.indexOf("rpe"), note: header.indexOf("notes"), workoutNote: header.indexOf("workout notes"),
    };
    const types: Record<string, string> = { w: "Warm-up", d: "Drop set", f: "Failure" };
    const rows = table.slice(1)
        // Rest timers and notes have rows of their own, between the sets.
        .filter(r => /^(\d+|[wdf])$/i.test(String(at(r, cols.order) ?? "").trim()))
        .map(r => {
            const [day, time] = splitDateTime(at(r, cols.date));
            const reps = positive(at(r, cols.reps));
            const distance = reps ? null : positive(at(r, distanceCol));
            return [
                day, time, at(r, cols.workout) ?? "", at(r, cols.exercise) ?? "", types[String(at(r, cols.order)).trim().toLowerCase()] ?? "",
                reps ?? "", num(at(r, weightCol)) ?? (reps ? 0 : ""), unit === "lb" ? "Lbs" : "Kg", rirFromRpe(at(r, cols.rpe)),
                distance ? (metres ? distance / 1000 : distance) : "", metres || unit === "kg" ? "Km" : "Miles",
                reps ? "" : positive(at(r, cols.seconds)) ?? "", at(r, cols.note) ?? "", at(r, cols.workoutNote) ?? "", "",
            ];
        });
    const weights = rows.map(r => r[6]).filter((w): w is number => typeof w === "number" && w > 0);
    return { app: "Strong", rows: [HEADER, ...rows], unit: { used: unit, ambiguous: !headerUnit && !asked && weights.length > 0, median: median(weights) } };
}

/** "0:25:00" or "25:00" as seconds. */
const clockSeconds = (v: Cell | undefined) => positive(String(v ?? "").split(":").reduce((total, part) => total * 60 + Number(part || 0), 0));

/** A distance in kilometres or miles, whichever is closest to the unit it was logged in. */
function fitNotesDistance(value: number | null, unit: string): [number | "", "Km" | "Miles"] {
    if (value === null) return ["", "Km"];
    if (unit.startsWith("mi")) return [value, "Miles"];
    if (unit === "ft") return [value / 5280, "Miles"];
    return [unit === "m" ? value / 1000 : value, "Km"];
}

function readFitNotes(table: Cell[][], header: string[], asked?: BodyUnit): ForeignTable {
    const weightCol = header.findIndex(h => /^weight( \((kgs?|lbs?)\))?$/.test(h));
    const named = /\((kgs?|lbs?)\)/.exec(header[weightCol] ?? "")?.[1];
    const unitCol = header.indexOf("weight unit");
    const at = (r: Cell[], name: string) => r[header.indexOf(name)];
    const unitOf = (r: Cell[]): BodyUnit | null => {
        const own = String(r[unitCol] ?? "").trim().toLowerCase() || named;
        return own ? (own.startsWith("l") ? "lb" : "kg") : null;
    };
    const data = table.slice(1);
    const used = data.map(unitOf).find(u => u !== null) ?? asked ?? "kg";

    // Comments are per set, Bloom's notes per exercise: an exercise's comments go together on its first row.
    const comments = new Map<string, Set<string>>();
    const keyOf = (r: Cell[]) => `${at(r, "date")}|${at(r, "exercise")}`;
    for (const r of data) {
        const comment = String(at(r, "comment") ?? "").trim();
        if (comment) comments.set(keyOf(r), (comments.get(keyOf(r)) ?? new Set()).add(comment));
    }

    const rows = data.map(r => {
        const [day] = splitDateTime(at(r, "date"));
        const reps = positive(at(r, "reps"));
        const [distance, distanceUnit] = fitNotesDistance(reps ? null : positive(at(r, "distance")), String(at(r, "distance unit") ?? "").trim().toLowerCase());
        const note = [...(comments.get(keyOf(r)) ?? [])].join(" · ");
        return [
            // Midday, so the day stays the day in every time zone.
            day, "12:00", "Workout", at(r, "exercise") ?? "", "",
            reps ?? "", num(r[weightCol]) || (reps ? 0 : ""), (unitOf(r) ?? used) === "lb" ? "Lbs" : "Kg", "",
            distance, distanceUnit, reps ? "" : clockSeconds(at(r, "time")) ?? "", note, "", "",
        ];
    });
    const weights = rows.map(r => r[6]).filter((w): w is number => typeof w === "number" && w > 0);
    const ambiguous = !asked && weights.length > 0 && !data.some(r => unitOf(r) !== null);
    return { app: "FitNotes", rows: [HEADER, ...rows], unit: { used, ambiguous, median: median(weights) } };
}
