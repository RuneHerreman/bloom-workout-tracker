import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchFromServer } from "../../assets/js/data/apiClient.ts";
import { acceptInboxActivity } from "../activity-inbox/api.ts";
import { buildCsv, buildJson } from "../export/exportData.ts";
import { parseImportFile, toImportBodies } from "../export/importData.ts";
import { buildCreateLogRequest, forgetLogs, getEverydayLogs, getLogs, getLogsOfEveryKind, setLogKind, type LoggedWorkout } from "./api.ts";
import { buildPreviousSetsLookup } from "./logbookUtils.ts";
import { entryToLog } from "./outbox.ts";
import { easeBackIn } from "./suggestions.ts";

vi.mock("../../assets/js/data/apiClient.ts", async original => ({
    ...await original<typeof import("../../assets/js/data/apiClient.ts")>(), fetchFromServer: vi.fn(),
}));
const server = vi.mocked(fetchFromServer);

const cardio = { type: "Cardio", order: 0, reps: null, weight: null, weightUnit: null, rir: null, duration: "00:12:00", distance: 2.2, distanceUnit: "km" as const };
const lift = { ...cardio, type: "Strength", reps: 5, weight: 80, weightUnit: "Kg", duration: null, distance: null, distanceUnit: null };
const log = (id: string, day: string, kind?: LoggedWorkout["kind"], set: typeof cardio | typeof lift = cardio): LoggedWorkout => ({
    id, userId: "u", loggedAt: `${day}T08:00:00`, name: id, note: null, kind,
    exercises: [{ exerciseId: "bike", order: 0, gpxData: null, sets: [set] }],
});

afterEach(() => { forgetLogs(); server.mockReset(); });

describe("everyday activity", () => {
    it("is fetched apart from workouts, and dropped together with them", async () => {
        server.mockImplementation(async path => ((path as string).includes("kind=Everyday") ? [log("ride", "2026-12-01", "Everyday")] : [log("run", "2026-12-02", "Workout")]));

        expect((await getLogs()).map(l => l.id)).toEqual(["run"]);
        expect((await getEverydayLogs()).map(l => l.id)).toEqual(["ride"]);
        expect((await getLogsOfEveryKind()).map(l => l.id)).toEqual(["run", "ride"]);
        expect(server).toHaveBeenCalledTimes(2);

        await setLogKind("ride", "Workout");
        await getLogsOfEveryKind();
        expect(server).toHaveBeenCalledTimes(5);
        expect(server).toHaveBeenNthCalledWith(3, "logs/ride/kind", "PUT", { kind: "Workout" });
    });

    it("is chosen when an activity from the inbox is logged", async () => {
        server.mockResolvedValue({ loggedWorkoutId: "w" });
        await acceptInboxActivity("a", "Everyday");
        await acceptInboxActivity("b");

        expect(server.mock.calls.map(c => c[0])).toEqual(["activity-inbox/a/accept?kind=Everyday", "activity-inbox/b/accept"]);
    });

    it("keeps its tag while it waits to be synced", async () => {
        const request = await buildCreateLogRequest("c", "School", [], null, undefined, null, null, undefined, "Everyday");

        expect(request.body.kind).toBe("Everyday");
        expect(entryToLog({ ...request, clientId: "c", createdAt: 0, status: "pending", attempts: 0 }).kind).toBe("Everyday");
        expect((await buildCreateLogRequest("d", "Run", [])).body).not.toHaveProperty("kind");
    });

    it("isn't last time's session, and doesn't end a break", () => {
        const logs = [log("run", "2026-12-01", "Workout"), log("ride", "2026-12-05", "Everyday", { ...cardio, distance: 9 })];
        expect(buildPreviousSetsLookup(logs)("bike")?.[0]?.distance).toBe(2.2);

        const lifts = [log("gym", "2026-11-01", "Workout", lift), log("move", "2026-12-05", "Everyday", lift)];
        expect(easeBackIn(lifts, new Date("2026-12-06T12:00:00")).breakDays).toBe(35);
    });

    it("survives a backup and import, as JSON and CSV", async () => {
        const exercises = { bike: { id: "bike", name: "Bike", description: "", type: "Cardio" as const, targetMuscles: [] } };
        const logs = [log("ride", "2026-12-01", "Everyday"), log("run", "2026-12-02", "Workout")];
        const json = await buildJson(logs, [], exercises, { includeGps: false, range: "all" }).text();
        const csv = await buildCsv(logs, exercises).text();

        for (const file of [new File([json], "b.json"), new File([csv], "b.csv", { type: "text/csv" })]) {
            const { workouts, warnings } = await parseImportFile(file);
            expect(warnings).toEqual([]);
            expect(toImportBodies(workouts, () => "bike").map(w => w.kind)).toEqual(["Everyday", undefined]);
        }
    });
});
