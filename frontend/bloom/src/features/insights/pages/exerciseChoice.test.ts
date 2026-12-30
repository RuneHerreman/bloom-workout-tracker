import { describe, expect, it } from "vitest";
import type { GetExerciseSeriesOutput } from "../api.ts";
import { inPart, liftInstead, partOf } from "./exerciseChoice.ts";

const params = (search: string) => new URLSearchParams(search);

describe("which logs count", () => {
    it("is all of them until something else is picked", () => {
        expect(partOf(params(""), true)).toBe("all");
        expect(partOf(params("kind=everyday"), true)).toBe("everyday");
        expect(partOf(params("kind=nonsense"), true)).toBe("all");
    });

    it("is all of them without everyday logs, whatever the address says", () => {
        expect(partOf(params("kind=everyday"), false)).toBe("all");
    });

    it("keeps training and everyday apart", () => {
        expect([inPart("Everyday", "training"), inPart("Everyday", "everyday"), inPart("Everyday", "all")]).toEqual([false, true, true]);
        expect([inPart("Workout", "training"), inPart(undefined, "everyday")]).toEqual([true, false]);
    });
});

describe("a strength view without an exercise", () => {
    const item = (exerciseId: string, measure: "Strength" | "Cardio") => ({ exerciseId, name: exerciseId, measure, sessions: 1, lastDay: "2026-01-01" });
    const data = { measure: "Cardio", exercises: [item("ride", "Cardio"), item("bench", "Strength")] } as GetExerciseSeriesOutput;

    it("goes to the lift done most when a ride is done more", () => {
        expect(liftInstead(undefined, params("show=heaviest"), data)).toBe("bench");
    });

    it("leaves the ride when it was asked for, or no view was", () => {
        expect(liftInstead("ride", params("show=heaviest"), data)).toBeNull();
        expect(liftInstead(undefined, params(""), data)).toBeNull();
        expect(liftInstead(undefined, params("show=heaviest"), { ...data, exercises: [item("ride", "Cardio")] })).toBeNull();
    });
});
