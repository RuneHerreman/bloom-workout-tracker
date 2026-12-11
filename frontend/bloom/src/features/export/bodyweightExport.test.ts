import { describe, expect, it } from "vitest";
import { buildCsv, buildJson, SET_COLUMNS, setRows } from "./exportData.ts";
import { parseImportFile, planImport, toImportBodies, workoutProblems } from "./importData.ts";
import type { Exercise } from "../exercises/api.ts";
import { withApiUnits, type LoggedSet, type LoggedWorkout } from "../logbook/api.ts";

const exercises: Record<string, Exercise> = {
    ring: { id: "ring", name: "Ring Pull Up", description: "d", type: "Strength", targetMuscles: ["Lats"], isCustom: true, bodyweightShare: 1 },
};
const set = (order: number, weight: number): LoggedSet =>
    ({ type: "Strength", order, reps: 10, weight, weightUnit: "Kg", rir: null, duration: null, distance: null, distanceUnit: null, loadKg: 80 + weight });
const log = {
    id: "l1", userId: "u", loggedAt: "2026-11-02T18:30:00", name: "Pull", note: null,
    exercises: [{ exerciseId: "ring", order: 1, gpxData: null, sets: [set(1, 10), set(2, -20)] }],
} as LoggedWorkout;

describe("bodyweight exercises in export and import", () => {
    it("exports what was logged, with the volume of the total load", () => {
        const volume = SET_COLUMNS.findIndex(c => c.startsWith("Volume"));
        expect(volume).toBeGreaterThan(-1);
        expect(setRows([log], exercises).map(r => r[volume])).toEqual([900, 600]);
    });

    it.each([
        ["CSV", () => buildCsv([log], exercises).text(), "logs.csv"],
        ["JSON", () => buildJson([log], [], exercises, { includeGps: false, range: "all" }).text(), "backup.json"],
    ])("reads added and assisted weight back from %s", async (_, build, name) => {
        const parsed = await parseImportFile(new File([await build()], name));
        expect(parsed.workouts[0]!.exercises[0]!.sets.map(s => s.weight)).toEqual([10, -20]);
        expect(workoutProblems(parsed.workouts[0]!, () => true)).toEqual([]);
        expect(workoutProblems(parsed.workouts[0]!)).toHaveLength(1);
        // The total load is the server's to work out: it refuses a body that carries it.
        expect(JSON.stringify(toImportBodies(parsed.workouts, r => r.name))).not.toContain("loadKg");
    });

    it("keeps a custom exercise's share of body weight", async () => {
        const text = await buildJson([log], [], exercises, { includeGps: false, range: "all" }).text();
        const plan = planImport(await parseImportFile(new File([text], "backup.json")), [], [], []);
        expect([...plan.exercises.values()]).toMatchObject([{ create: { bodyweightShare: 1 } }]);
    });
});

describe("saving a bodyweight set", () => {
    it("sends the assistance and leaves the total load out", () => {
        expect(JSON.parse(JSON.stringify(withApiUnits([set(1, -20)])))[0]).toEqual(expect.objectContaining({ weight: -20 }));
        expect(JSON.stringify(withApiUnits([set(1, -20)]))).not.toContain("loadKg");
    });
});
