import { describe, expect, it } from "vitest";
import type { LoggedWorkout } from "../logbook/api.ts";
import { buildRecentWorkouts, calculateDashboardStats, effortPerWeek, estimatedOneRepMax, workoutVolumeKg } from "./transforms.ts";

const NOW = new Date(2026, 11, 10, 12); // Thursday 10 December 2026

function session(daysAgo: number, exerciseId: string, sets: { kg: number; reps: number; rir?: number | null; warmUp?: boolean }[]): LoggedWorkout {
    const at = new Date(NOW);
    at.setDate(at.getDate() - daysAgo);
    return {
        loggedAt: at.toISOString(),
        exercises: [{
            exerciseId,
            sets: sets.map((s, i) => ({
                type: "Strength", order: i, duration: null, distance: null, distanceUnit: null,
                reps: s.reps, weight: s.kg, weightUnit: "kg", rir: s.rir ?? null, marker: s.warmUp ? "WarmUp" : null,
            })),
        }],
    } as unknown as LoggedWorkout;
}

describe("estimatedOneRepMax", () => {
    it("follows the lift trained most often, its best set per week", () => {
        const logs = [
            session(20, "squat", [{ kg: 100, reps: 5 }]),
            session(13, "squat", [{ kg: 100, reps: 5 }, { kg: 105, reps: 5 }]),
            session(1, "squat", [{ kg: 140, reps: 1, warmUp: true }, { kg: 110, reps: 3 }]),
            session(2, "bench", [{ kg: 80, reps: 5 }]),
        ];
        const out = estimatedOneRepMax(logs, NOW, 4)!;
        expect(out.exerciseId).toBe("squat");
        expect(out.weeks).toHaveLength(4);
        // 20 and 13 days ago fall in the first two weeks; nothing the week before this one.
        expect(out.weeks[2]).toBeNull();
        // The warm-up single doesn't count; the 110 × 3 does.
        expect(out.current).toBe(out.weeks[3]);
        expect(out.current).toBeGreaterThan(110);
        expect(out.current).toBeLessThan(140);
        expect(out.weeks[1]!).toBeGreaterThan(out.weeks[0]!);
    });

    it("needs a lift trained at least twice", () => {
        expect(estimatedOneRepMax([session(1, "squat", [{ kg: 100, reps: 5 }])], NOW)).toBeNull();
    });
});

describe("effortPerWeek", () => {
    it("averages the reps in reserve that were logged, per week", () => {
        const logs = [
            session(1, "squat", [{ kg: 100, reps: 5, rir: 2 }, { kg: 100, reps: 5, rir: 1 }, { kg: 100, reps: 5 }]),
            session(8, "squat", [{ kg: 100, reps: 5, rir: 3 }]),
        ];
        expect(effortPerWeek(logs, NOW, 3)).toEqual([null, 3, 1.5]);
    });

    it("takes a workout's own rating when none of its sets has RIR", () => {
        const rated = { ...session(1, "squat", [{ kg: 100, reps: 5 }, { kg: 100, reps: 5 }]), sessionRpe: 8 };
        const both = { ...session(8, "squat", [{ kg: 100, reps: 5, rir: 1 }, { kg: 100, reps: 5 }]), sessionRpe: 5 };
        expect(effortPerWeek([rated, both], NOW, 2)).toEqual([1, 2]);
    });
});

describe("workoutVolumeKg", () => {
    it("leaves warm-up sets out", () => {
        const log = session(1, "squat", [{ kg: 60, reps: 5, warmUp: true }, { kg: 100, reps: 5 }]);
        expect(workoutVolumeKg(log)).toBe(500);
    });
});

describe("week streak", () => {
    const set = [{ kg: 100, reps: 5 }];

    it("counts days trained, not sessions", () => {
        const logs = [session(1, "squat", set), session(1, "bench", set)];
        const stats = calculateDashboardStats(logs, 2, NOW);
        expect(stats.workoutsThisWeek).toBe(2);
        expect(stats.weekStreak).toBe(0);
        expect(stats.bestWeekStreak).toBe(0);
    });

    it("counts a week with enough days", () => {
        const stats = calculateDashboardStats([session(1, "squat", set), session(2, "bench", set)], 2, NOW);
        expect(stats.weekStreak).toBe(1);
        expect(stats.bestWeekStreak).toBe(1);
    });
});

describe("buildRecentWorkouts", () => {
    it("gives each session its one number: weight moved for lifting, distance for a run, newest first", () => {
        const lift = { ...session(3, "squat", [{ kg: 60, reps: 5, warmUp: true }, { kg: 100, reps: 10 }]), id: "lift", name: "Legs" };
        const run = { ...session(1, "run", []), id: "run", name: "Run" };
        run.exercises = [{ exerciseId: "run", order: 1, sets: [{ type: "Cardio", order: 1, duration: "00:26:00", distance: 5.2, distanceUnit: "km" }] }] as unknown as LoggedWorkout["exercises"];
        expect(buildRecentWorkouts([lift, run], {})).toMatchObject([
            { id: "run", kind: "cardio", value: "5.2", unit: "km", done: "26 min" },
            { id: "lift", kind: "strength", value: "1.0", unit: "t", done: "1 ex · 1 set" },
        ]);
    });
});
