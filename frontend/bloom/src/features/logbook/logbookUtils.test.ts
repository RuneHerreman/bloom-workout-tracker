import { describe, expect, it } from "vitest";
import type { LoggedExercise, LoggedSet, LoggedWorkout } from "./api.ts";
import { cardioSummary, collapseEveryday, defaultSet, duplicateSet, findMissingReps, prefilledFirstSet, resolveHints } from "./logbookUtils.ts";

const strength = (reps: number | null, weight: number | null, extra: Partial<LoggedSet> = {}): LoggedSet => ({
    type: "Strength", order: 1, reps, weight, weightUnit: "kg", rir: null, marker: null,
    duration: null, distance: null, distanceUnit: null, ...extra,
});
const exercise = (sets: LoggedSet[]): LoggedExercise => ({ exerciseId: "squat", order: 1, sets, gpxData: null, note: null, gear: [] });

describe("defaultSet", () => {
    it("makes nothing up for an exercise you've never logged", () => {
        expect(defaultSet("Strength")).toMatchObject({ reps: null, weight: null });
        expect(defaultSet("Cardio")).toMatchObject({ duration: null, distance: null });
    });
});

describe("prefilledFirstSet / duplicateSet", () => {
    it("leaves the fields empty and shows last time as a hint", () => {
        const set = prefilledFirstSet("Strength", [strength(5, 60, { rir: 2 })]);
        expect(set).toMatchObject({ reps: null, weight: null, rir: null, hint: { reps: 5, weight: 60 } });
    });

    it("hints the row above with what it shows: typed values, else its own hint", () => {
        const above = strength(null, 62.5, { hint: { reps: 5, weight: 60 } });
        expect(duplicateSet(above, 2)).toMatchObject({ order: 2, reps: null, weight: null, hint: { reps: 5, weight: 62.5 } });
    });
});

describe("resolveHints", () => {
    it("fills empty fields from the hint and never sends the hint", () => {
        const [ex] = resolveHints([exercise([strength(null, 70, { hint: { reps: 5, weight: 60 } })])]);
        expect(ex.sets[0]).toMatchObject({ reps: 5, weight: 70 });
        expect(ex.sets[0]).not.toHaveProperty("hint");
    });

    it("saves an empty weight with no hint as bodyweight", () => {
        expect(resolveHints([exercise([strength(10, null)])])[0].sets[0].weight).toBe(0);
    });
});

describe("findMissingReps", () => {
    it("finds a set with no reps typed and none from last time", () => {
        const ex = exercise([strength(5, 60), strength(null, 60)]);
        expect(findMissingReps([ex])).toEqual({ exercise: ex, setIndex: 1 });
        expect(findMissingReps([exercise([strength(null, 60, { hint: { reps: 8 } })])])).toBeNull();
    });
});

describe("cardioSummary", () => {
    const set = (type: "Cardio" | "Strength", distance: number | null, duration: string | null) =>
        ({ type, order: 1, reps: type === "Strength" ? 5 : null, weight: null, weightUnit: null, rir: null, duration, distance, distanceUnit: "km" });
    const log = (...sets: ReturnType<typeof set>[]) => ({ exercises: [{ sets }] }) as unknown as import("./api.ts").LoggedWorkout;

    it("reads distance and time of a cardio-only log", () => {
        expect(cardioSummary(log(set("Cardio", 5.2, "00:26:00")))).toBe("5.2 km · 26 min");
        expect(cardioSummary(log(set("Cardio", null, "01:05:00")))).toBe("1h 05m");
    });
    it("adds several logs up", () => {
        expect(cardioSummary(log(set("Cardio", 2, "00:10:00")), log(set("Cardio", 1.9, "00:55:00")))).toBe("3.9 km · 1h 05m");
    });
    it("is null for strength or mixed logs and empty cardio", () => {
        expect(cardioSummary(log(set("Strength", null, null)))).toBeNull();
        expect(cardioSummary(log(set("Cardio", 1, null), set("Strength", null, null)))).toBeNull();
        expect(cardioSummary(log(set("Cardio", null, null)))).toBeNull();
    });
});

describe("collapseEveryday", () => {
    const log = (id: string, kind: LoggedWorkout["kind"]) => ({ id, kind }) as LoggedWorkout;
    const rows = (...logs: LoggedWorkout[]) => collapseEveryday(logs).map(r => [r.key, r.logs.map(l => l.id).join(",")]);

    it("puts everyday activity that follows on each other in one row, and never hides a workout", () => {
        expect(rows(log("a", "Everyday"), log("b", "Everyday"), log("c", "Workout"), log("d", "Workout"), log("e", "Everyday")))
            .toEqual([["b", "a,b"], ["c", "c"], ["d", "d"], ["e", "e"]]);
    });
    it("keeps the row's key when a new one joins on top", () => {
        const [b, c] = [log("b", "Everyday"), log("c", "Everyday")];
        expect(collapseEveryday([log("new", "Everyday"), b, c])[0].key).toBe(collapseEveryday([b, c])[0].key);
    });
});
