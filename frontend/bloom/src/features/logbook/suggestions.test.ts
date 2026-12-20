import { describe, expect, it } from "vitest";
import type { LoggedSet, LoggedWorkout } from "./api.ts";
import type { SessionPlanExerciseData, WorkoutTemplate } from "../templates/api.ts";
import { sessionAdvice, adviceLines } from "./suggestions.ts";
import { planToSets, resolveHints, templateToExercises } from "./logbookUtils.ts";

// The weights themselves are worked out on the server (SessionPlannerTests); the app keeps the note and the placeholders.

const NOW = new Date(2026, 11, 10, 18, 0);
const ago = (days: number) => new Date(2026, 11, 10 - days, 18, 0).toISOString();

const set = (reps: number, weight: number, rir: number | null = null, over: Partial<LoggedSet> = {}): LoggedSet =>
    ({ type: "Strength", order: 1, reps, weight, weightUnit: "Kg", rir, duration: null, distance: null, distanceUnit: null, ...over });
const log = (days: number, ...sets: LoggedSet[]): LoggedWorkout => ({
    id: `log-${days}`, userId: "u", loggedAt: ago(days), name: "Log", note: null,
    exercises: [{ exerciseId: "bench", order: 1, gpxData: null, sets: sets.map((s, i) => ({ ...s, order: i + 1 })) }],
});

describe("the note above a session", () => {
    it("says why readiness holds back, and normal readiness says nothing", () => {
        const logs = [log(3, set(5, 97.5, 2))];
        const a = sessionAdvice(logs, { low: true, reasons: ["HRV is 18% below your normal."] }, NOW)!;
        expect(adviceLines(a)).toEqual(["Readiness is low, so the suggested weights are held back.", "HRV is 18% below your normal."]);
        expect(sessionAdvice(logs, { low: false, reasons: [] }, NOW)).toBeNull();
        expect(sessionAdvice(logs, null, NOW)).toBeNull();
    });

    it("after 3 weeks off: a rep more in reserve, and why", () => {
        const logs = [log(21, set(1, 120, 0))];
        expect(sessionAdvice(logs, null, NOW)).toMatchObject({ extraRir: 1, breakDays: 21 });
        expect(adviceLines(sessionAdvice(logs, null, NOW)!)[0]).toMatch(/^You're back after 3 weeks without lifting, so this starts easier: 1 more rep in reserve/);
        expect(sessionAdvice([log(13, set(1, 120, 0))], null, NOW)).toBeNull();
    });

    it("after 4 weeks: 2 reps more, and 1 in the second session back; a new user has no break", () => {
        expect(sessionAdvice([log(28, set(5, 80))], null, NOW)).toMatchObject({ extraRir: 2, breakDays: 28 });
        expect(sessionAdvice([log(2, set(5, 80)), log(30, set(5, 80))], null, NOW)).toMatchObject({ extraRir: 1, breakDays: 28 });
        expect(sessionAdvice([log(2, set(5, 80)), log(23, set(5, 80))], null, NOW)).toBeNull();
        expect(sessionAdvice([], null, NOW)).toBeNull();
    });
});

describe("the target RIR of a template", () => {
    it("is a placeholder, saved when left empty; a typed one wins", () => {
        const template: WorkoutTemplate = { id: "t", userId: "u", name: "Push", exercises: [
            { exerciseId: "bench", order: 1, sets: [1, 2].map(order => ({ type: "Strength" as const, order, reps: 5, rir: 2, duration: null, distance: null, distanceUnit: null })) }] };
        const [ex] = templateToExercises(template, () => undefined);
        ex.sets[1].rir = 0;
        expect(resolveHints([ex])[0].sets.map(s => s.rir)).toEqual([2, 0]);
    });
});

describe("the server's plan in a draft", () => {
    const plan: SessionPlanExerciseData = {
        exerciseId: "bench", name: "Bench Press", order: 1, note: null, gear: [], group: null, loadStyle: "TopSetBackOff",
        backOffPercent: 10, weightUnit: "kg", missing: null, repsFactor: 1, calibrationSets: 0, weightStep: null, learnedWeightStep: null, chosenWeightStep: null,
        sets: [
            { order: 1, marker: "WarmUp", type: "Strength", reps: 10, rir: null, weight: 20, duration: null, distance: null, distanceUnit: null },
            { order: 2, marker: null, type: "Strength", reps: 5, rir: 2, weight: 97.5, duration: null, distance: null, distanceUnit: null },
            { order: 3, marker: null, type: "Strength", reps: 5, rir: 4, weight: null, duration: null, distance: null, distanceUnit: null },
        ],
    };

    it("shows its weights as placeholders, warm-ups marked; without one last time's working set shows", () => {
        const sets = planToSets(plan, [set(5, 90, 2), set(5, 85, 2, { order: 2 })]);
        expect(sets.map(s => s.marker)).toEqual(["WarmUp", null, null]);
        expect(sets.map(s => s.hint?.weight)).toEqual([20, 97.5, 85]);
        expect(sets.map(s => s.hint?.rir ?? null)).toEqual([null, 2, 4]);
        expect(resolveHints([{ exerciseId: "bench", order: 1, gpxData: null, sets }])[0].sets.map(s => s.weight)).toEqual([20, 97.5, 85]);
    });
});
