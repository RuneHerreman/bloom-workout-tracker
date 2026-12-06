import { describe, it, expect } from "vitest";
import { buildCsv, buildJson, buildTemplatesJson, SET_COLUMNS, setRows } from "./exportData.ts";
import { parseImportFile, toImportBodies, toTemplateExercises } from "./importData.ts";
import type { Exercise } from "../exercises/api.ts";
import type { LoggedWorkout } from "../logbook/api.ts";
import type { WorkoutTemplate } from "../templates/api.ts";

const exercises: Record<string, Exercise> = {
    curl: { id: "curl", name: "Curl", description: "", type: "Strength", targetMuscles: ["Biceps"] },
    pushdown: { id: "pushdown", name: "Pushdown", description: "", type: "Strength", targetMuscles: ["Triceps"] },
    squat: { id: "squat", name: "Squat", description: "", type: "Strength", targetMuscles: ["Quads"] },
};
const set = (order: number, reps: number) => ({ type: "Strength" as const, order, reps, weight: 20, weightUnit: "Kg" as const, rir: null, duration: null, distance: null, distanceUnit: null });
const log: LoggedWorkout = {
    id: "l1", userId: "u", loggedAt: "2026-11-02T18:30:00", name: "Arms", note: null, type: "Strength" as const, order: 0,
    exercises: [
        { exerciseId: "squat", order: 1, gpxData: null, sets: [set(1, 5)] },
        { exerciseId: "curl", order: 2, gpxData: null, group: { letter: "A", position: 1 }, sets: [set(1, 10), set(2, 10)] },
        { exerciseId: "pushdown", order: 3, gpxData: null, group: { letter: "A", position: 2 }, sets: [set(1, 12), set(2, 12)] },
    ],
} as LoggedWorkout;
const template: WorkoutTemplate = {
    id: "t1", userId: "u", name: "Arms",
    exercises: [
        { exerciseId: "curl", order: 1, group: { letter: "A", position: 1 }, sets: [{ type: "Strength", order: 1, reps: 10, duration: null, distance: null, distanceUnit: null }] },
        { exerciseId: "pushdown", order: 2, group: { letter: "A", position: 2 }, sets: [{ type: "Strength", order: 1, reps: 12, duration: null, distance: null, distanceUnit: null }] },
    ],
};

const groupsOf = (w: { exercises: { group: { letter: string; position: number } | null }[] }) => w.exercises.map(e => e.group && `${e.group.letter}${e.group.position}`);

describe("supersets in export and import", () => {
    it("keeps the grouping in a CSV", async () => {
        const text = await buildCsv([log], exercises).text();
        expect(text.split("\r\n")[0]).toMatch(/,Superset$/);
        const parsed = await parseImportFile(new File([text], "logs.csv", { type: "text/csv" }));
        expect(parsed.warnings).toEqual([]);
        expect(groupsOf(parsed.workouts[0]!)).toEqual([null, "A1", "A2"]);
        expect(parsed.workouts[0]!.exercises.map(e => e.sets.length)).toEqual([1, 2, 2]);
    });

    // The workbook's Sets sheet is built from the same rows as the CSV (reading .xlsx back needs a browser's DOMParser).
    it("puts the grouping in the Superset column of the Excel Sets sheet", () => {
        const column = SET_COLUMNS.indexOf("Superset");
        expect(setRows([log], exercises).map(r => r[column])).toEqual(["", "A1", "A1", "A2", "A2"]);
    });

    it("keeps the grouping in the JSON backup, for workouts and templates", async () => {
        const text = await buildJson([log], [template], exercises, { includeGps: false, range: "all" }).text();
        const json = JSON.parse(text);
        expect(json.workouts[0].exercises.map((e: { group: string | null }) => e.group)).toEqual([null, "A1", "A2"]);
        const parsed = await parseImportFile(new File([text], "backup.json", { type: "application/json" }));
        expect(groupsOf(parsed.workouts[0]!)).toEqual([null, "A1", "A2"]);
        expect(groupsOf(parsed.templates[0]!)).toEqual(["A1", "A2"]);
    });

    it("hands the grouping on to the API bodies", async () => {
        const text = await buildTemplatesJson([template], exercises).text();
        const parsed = await parseImportFile(new File([text], "t.json", { type: "application/json" }));
        const ids = (ref: { name: string }) => ref.name;
        expect(toTemplateExercises(parsed.templates[0]!, ids).map(e => e.group)).toEqual([{ letter: "A", position: 1 }, { letter: "A", position: 2 }]);

        const logText = await buildJson([log], [], exercises, { includeGps: false, range: "all" }).text();
        const parsedLog = await parseImportFile(new File([logText], "b.json", { type: "application/json" }));
        expect(toImportBodies(parsedLog.workouts, ids)[0]!.exercises.map(e => e.group)).toEqual([null, { letter: "A", position: 1 }, { letter: "A", position: 2 }]);
    });

    it("ignores a group of one in a file instead of failing the workout", async () => {
        const text = JSON.stringify({ workouts: [{ loggedAt: "2026-11-02T18:30:00", name: "Arms", exercises: [
            { exerciseName: "Curl", group: "A1", sets: [{ type: "Strength", reps: 5, weight: 10 }] },
            { exerciseName: "Squat", sets: [{ type: "Strength", reps: 5, weight: 10 }] },
        ] }] });
        const parsed = await parseImportFile(new File([text], "b.json", { type: "application/json" }));
        expect(groupsOf(parsed.workouts[0]!)).toEqual([null, null]);
    });
});
