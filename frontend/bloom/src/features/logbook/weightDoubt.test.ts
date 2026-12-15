import { describe, expect, it } from "vitest";
import type { LoggedSet, LoggedWorkout } from "./api.ts";
import { bestLoggedKg, weightDoubt } from "./weightDoubt.ts";

const set = (weight: number | null, over: Partial<LoggedSet> = {}) =>
    ({ order: 1, type: "Strength", reps: 5, weight, weightUnit: "kg", ...over }) as LoggedSet;
const log = (id: string, exerciseId: string, ...sets: LoggedSet[]) => ({ id, exercises: [{ exerciseId, sets }] }) as unknown as LoggedWorkout;

describe("weightDoubt", () => {
    it("asks about an extra digit", () => {
        expect(weightDoubt([set(80), set(1000)], 100)).toBe("1,000 kg is far above your best of 100 kg. Is that right?");
    });

    it("says nothing about a record or a light lift that doubles", () => {
        expect(weightDoubt([set(120)], 100)).toBeNull();
        expect(weightDoubt([set(10)], 4)).toBeNull();
        expect(weightDoubt([set(null)], 100)).toBeNull();
    });

    it("without a best only asks about what nobody lifts", () => {
        expect(weightDoubt([set(300)], 0)).toBeNull();
        expect(weightDoubt([set(9999)], 0)).toBe("9,999 kg is a lot. Is that right?");
    });

    it("takes the best from other workouts and skips earlier typos", () => {
        const logs = [log("a", "bench", set(100), set(9999)), log("b", "bench", set(140)), log("c", "squat", set(200))];
        expect(bestLoggedKg(logs, "bench", "b")).toBe(100);
        expect(bestLoggedKg(logs, "curl")).toBe(0);
    });
});
