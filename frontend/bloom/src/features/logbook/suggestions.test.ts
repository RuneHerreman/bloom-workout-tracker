import { describe, expect, it } from "vitest";
import type { LoggedSet, LoggedWorkout, SessionAdvice } from "./api.ts";
import type { WorkoutTemplate } from "../templates/api.ts";
import { buildSuggester, loadFor, sessionAdvice, adviceLines } from "./suggestions.ts";
import { resolveHints, templateToExercises } from "./logbookUtils.ts";

const NOW = new Date(2026, 11, 10, 18, 0);
const ago = (days: number) => new Date(2026, 11, 10 - days, 18, 0).toISOString();

const set = (reps: number, weight: number, rir: number | null = null, over: Partial<LoggedSet> = {}): LoggedSet =>
    ({ type: "Strength", order: 1, reps, weight, weightUnit: "Kg", rir, duration: null, distance: null, distanceUnit: null, ...over });
const log = (days: number, ...sets: LoggedSet[]): LoggedWorkout => ({
    id: `log-${days}`, userId: "u", loggedAt: ago(days), name: "Log", note: null,
    exercises: [{ exerciseId: "bench", order: 1, gpxData: null, sets: sets.map((s, i) => ({ ...s, order: i + 1 })) }],
});
const advice = (over: Partial<SessionAdvice>): SessionAdvice => ({ low: false, reasons: [], extraRir: 0, breakDays: 0, ...over });
const bench = (logs: LoggedWorkout[], target: { reps: number; plannedRir?: number }, a: SessionAdvice | null = null) =>
    buildSuggester(logs, a, NOW)("bench", { order: 1, ...target });

describe("suggested load", () => {
    // The table in .agents/docs/readiness.md: reps to failure (reps + RIR) → % of the one rep max.
    it.each([[1, 100], [2, 95.5], [3, 92.6], [4, 89.9], [5, 87.3], [6, 84.7], [7, 82.2], [8, 79.7], [9, 77.3], [10, 75], [12, 70.4], [15, 63.8]])(
        "%i reps to failure is %f%% of the one rep max", (reps, pct) => {
            expect(loadFor(100, reps, 0, 0.1)).toBeCloseTo(Math.floor(pct * 10 + 1e-9) / 10, 0);
            expect(Math.abs(loadFor(100, reps, 0, 0.1) - pct)).toBeLessThanOrEqual(0.1 + 1e-9);
        });

    it("a one rep max of 120 kg and 5 reps @ RIR 2: 82.2%, rounded down to the plates", () => {
        expect(bench([log(3, set(1, 120, 0))], { reps: 5, plannedRir: 2 })).toEqual({ weight: 97.5, weightUnit: "kg", rir: 2 });
    });

    it("repeating last session's reps and RIR suggests last session's weight", () => {
        expect(bench([log(3, set(5, 97.5, 2))], { reps: 5 })).toMatchObject({ weight: 97.5, rir: 2 });
        // Without any RIR there is none to aim for either.
        expect(bench([log(3, set(5, 97.5))], { reps: 5 })).toMatchObject({ weight: 97.5, rir: null });
    });

    it("uses the best set of the last six weeks, and the last session when that's longer ago", () => {
        expect(bench([log(3, set(5, 80, 2)), log(20, set(5, 100, 2)), log(60, set(5, 140, 2))], { reps: 5, plannedRir: 2 })!.weight).toBe(100);
        expect(bench([log(60, set(5, 90, 2)), log(90, set(5, 140, 2))], { reps: 5, plannedRir: 2 })!.weight).toBe(90);
    });

    it("ignores warm-ups and drop sets", () => {
        expect(bench([log(3, set(5, 80, 2), set(5, 200, 2, { marker: "DropSet" }), set(5, 200, 2, { marker: "WarmUp" }))], { reps: 5, plannedRir: 2 })!.weight).toBe(80);
    });

    it("knows nothing about a new exercise, bodyweight or sets of more than 15 to failure", () => {
        expect(bench([], { reps: 5 })).toBeNull();
        expect(bench([log(3, set(10, 0))], { reps: 10 })).toBeNull();
        expect(bench([log(3, set(5, 100))], { reps: 14, plannedRir: 2 })).toBeNull();
    });

    it("rounds pounds to 5", () => {
        expect(bench([log(3, set(5, 225, 2, { weightUnit: "Lbs" }))], { reps: 5, plannedRir: 3 })).toMatchObject({ weight: 215, weightUnit: "lbs" });
    });
});

describe("low readiness", () => {
    const low = advice({ low: true, reasons: ["HRV is 18% below your normal."] });

    it("holds the weight of last time, where normal readiness goes up", () => {
        const logs = [log(3, set(5, 97.5, 4))];
        expect(bench(logs, { reps: 5, plannedRir: 2 })!.weight).toBe(102.5);
        // Last time's 97.5 is two steps down; readiness never takes off more than one.
        expect(bench(logs, { reps: 5, plannedRir: 2 }, low)!.weight).toBe(100);
        expect(bench([log(3, set(5, 97.5, 3))], { reps: 5, plannedRir: 2 })!.weight).toBe(100);
        expect(bench([log(3, set(5, 97.5, 3))], { reps: 5, plannedRir: 2 }, low)!.weight).toBe(97.5);
    });

    it("changes nothing when there is nothing to hold back", () => {
        const logs = [log(3, set(5, 97.5, 2))];
        expect(bench(logs, { reps: 5, plannedRir: 2 }, low)).toEqual(bench(logs, { reps: 5, plannedRir: 2 }));
    });

    it("says why, and normal readiness says nothing", () => {
        const logs = [log(3, set(5, 97.5, 2))];
        const a = sessionAdvice(logs, { low: true, reasons: ["HRV is 18% below your normal."] }, NOW)!;
        expect(adviceLines(a)).toEqual(["Readiness is low, so the suggested weights are held back.", "HRV is 18% below your normal."]);
        expect(sessionAdvice(logs, { low: false, reasons: [] }, NOW)).toBeNull();
        expect(sessionAdvice(logs, null, NOW)).toBeNull();
    });
});

describe("back after a break", () => {
    const template: WorkoutTemplate = { id: "t", userId: "u", name: "Push", exercises: [
        { exerciseId: "bench", order: 1, sets: [1, 2, 3].map(order => ({ type: "Strength" as const, order, reps: 5, rir: 2, duration: null, distance: null, distanceUnit: null })) },
        { exerciseId: "fly", order: 2, sets: [1, 2].map(order => ({ type: "Strength" as const, order, reps: 12, duration: null, distance: null, distanceUnit: null })) },
    ] };
    const start = (logs: LoggedWorkout[]) => {
        const a = sessionAdvice(logs, null, NOW);
        return templateToExercises(template, () => undefined, buildSuggester(logs, a, NOW), !!a?.extraRir);
    };

    it("after 3 weeks: a rep more in reserve, a set less, and why", () => {
        const logs = [log(21, set(1, 120, 0))];
        const [benchEx, fly] = start(logs);
        expect(benchEx.sets).toHaveLength(2);
        expect(benchEx.sets[0].hint).toMatchObject({ reps: 5, weight: 95, rir: 3 });
        expect(fly.sets).toHaveLength(2);
        expect(adviceLines(sessionAdvice(logs, null, NOW)!)[0]).toMatch(/^You're back after 3 weeks without lifting, so this starts easier: 1 more rep in reserve/);
    });

    it("not within two weeks", () => {
        const [benchEx] = start([log(13, set(1, 120, 0))]);
        expect(benchEx.sets.map(s => s.hint?.weight)).toEqual([97.5, 97.5, 97.5]);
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

describe("bodyweight exercises", () => {
    const own = () => 80;
    const pullUp = (logs: LoggedWorkout[], a: SessionAdvice | null = null) => buildSuggester(logs, a, NOW, own)("bench", { order: 1, reps: 5 });

    it("suggests what to add, not the total", () => {
        expect(pullUp([log(3, set(5, 10, 2, { loadKg: 90 }))])).toMatchObject({ weight: 10, weightUnit: "kg" });
    });

    it("suggests assistance below 0, and plain body weight as 0", () => {
        expect(pullUp([log(3, set(5, -20, 2, { loadKg: 60 }))])).toMatchObject({ weight: -20 });
        expect(pullUp([log(3, set(5, 0, 2, { loadKg: 80 }))])).toMatchObject({ weight: 0 });
    });

    it("follows body weight: 2 kg heavier since means less on the belt", () => {
        expect(pullUp([log(3, set(5, 10, 2, { loadKg: 88 }))])).toMatchObject({ weight: 7.5 });
    });

    it("works before a session has synced, without a total from the server", () => {
        expect(pullUp([log(3, set(5, 10, 2))])).toMatchObject({ weight: 10 });
    });

    it("holds when readiness is low", () => {
        expect(pullUp([log(3, set(5, 10, 2, { loadKg: 90 })), log(20, set(5, 30, 2, { loadKg: 110 }))], advice({ low: true }))).toMatchObject({ weight: 27.5 });
    });
});
