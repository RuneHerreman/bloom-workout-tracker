import { describe, expect, it } from "vitest";
import { courseOver } from "./raceMath.ts";
import type { Race } from "../cardio-fuel/api.ts";
import type { LoggedWorkout } from "../logbook/api.ts";
import { clock, clockDiff, courseFrom, earlierRaces, paceSplits, predictedSeconds, recentTraining, resultFromLogs, runMinutes, slopeCost, speedText } from "./raceMath.ts";

const race = (patch: Partial<Race> = {}): Race => ({
    id: "r", name: "10K", date: "2027-04-11", startTime: "09:00:00", sport: "Running", distanceKm: 10, minutes: 50, swimMinutes: null, bikeMinutes: null,
    transition1Minutes: null, transition2Minutes: null, swimKm: null, bikeKm: null, runKm: null, effort: "AllOut", course: null, result: null, ...patch,
});
const sports = new Map([["run", "Run"], ["ride", "Ride"], ["swim", "Swim"]]);
const log = (id: string, on: string, exerciseId: string, distance: number, duration: string) => ({
    id, loggedAt: `${on}T10:00:00`, kind: "Workout", exercises: [{ exerciseId, sets: [{ type: "Cardio", distance, distanceUnit: "km", duration }] }],
}) as unknown as LoggedWorkout;

describe("pacing", () => {
    it("is even on the flat and adds up to the goal", () => {
        const splits = paceSplits(3000, 10, null);
        expect(splits).toHaveLength(10);
        expect(splits.every(s => Math.abs(s.seconds - 300) < 0.01)).toBe(true);
        expect(splits.at(-1)!.elapsed).toBeCloseTo(3000);
    });
    it("is slower up and faster down, with the same finish", () => {
        const [up, down] = paceSplits(600, 2, { lengthM: 2000, heightsM: [0, 25, 50, 25, 0] });
        expect(up!.seconds).toBeGreaterThan(330);
        expect(down!.seconds).toBeLessThan(270);
        expect(up!.climbM).toBe(50);
        expect(down!.elapsed).toBeCloseTo(600);
    });
    it("keeps the last bit of an uneven distance", () => {
        const splits = paceSplits(6330, 21.1, null, 5);
        expect(splits.map(s => [s.fromKm, s.toKm])).toEqual([[0, 5], [5, 10], [10, 15], [15, 20], [20, 21.1]]);
        expect(splits.at(-1)!.seconds).toBeCloseTo(330);
    });
    it("knows a slope's price", () => {
        expect(slopeCost(0)).toBe(1);
        expect(slopeCost(0.05)).toBeGreaterThan(1.25);
        expect(slopeCost(-0.1)).toBe(0.88);
    });
    it("reads a course's hills", () => {
        const course = courseFrom(Array.from({ length: 101 }, (_, i) => ({ distanceKm: i / 20, ele: i <= 50 ? i : 100 - i })))!;
        expect(course.lengthM).toBe(5000);
        expect(course.heightsM).toHaveLength(51);
        expect(Math.max(...course.heightsM)).toBeGreaterThan(47);
        expect(courseFrom([{ distanceKm: 0 }, { distanceKm: 5 }])).toBeNull();
    });
});

describe("times", () => {
    it("reads like a clock", () => {
        expect([clock(3599.6), clock(65), clockDiff(-72), clockDiff(5)]).toEqual(["1:00:00", "1:05", "−1:12", "+0:05"]);
        expect(speedText("Run", 10, 3000)).toEqual({ value: "5:00", unit: "/km" });
        expect(speedText("Swim", 1.5, 1800)).toEqual({ value: "2:00", unit: "/100 m" });
        expect(speedText("Ride", 40, 4800)).toEqual({ value: "30.0", unit: "km/h" });
    });
    it("leaves the run what the other legs and transitions don't take", () =>
        expect(runMinutes(race({ minutes: 165, swimMinutes: 30, bikeMinutes: 75, transition1Minutes: 3, transition2Minutes: 2 }))).toBe(55));
    it("predicts a distance in between, not one that's twice as far", () => {
        const predictions = { exponent: 1.06, races: [{ key: "10k", seconds: 3000 }] } as never;
        expect(predictedSeconds(predictions, 16)).toBeCloseTo(3000 * 1.6 ** 1.06);
        expect(predictedSeconds(predictions, 42.2)).toBeNull();
    });
});

describe("what was done", () => {
    it("counts four weeks for the volume and 30 days for the longest", () => {
        const logs = [log("a", "2027-01-20", "run", 12, "01:10:00"), log("b", "2027-01-03", "run", 20, "02:00:00"), log("c", "2026-12-20", "run", 30, "03:00:00"), log("d", "2027-01-21", "ride", 40, "01:30:00")];
        const now = recentTraining(logs, sports, "2027-02-01");
        expect(now.Run).toEqual({ weekKm: 3, longestKm: 20 });
        expect(now.Ride).toEqual({ weekKm: 10, longestKm: 40 });
    });
    it("finds the race among that day's runs, not the warm-up", () => {
        const logs = [log("warm", "2027-04-11", "run", 2, "00:12:00"), log("race", "2027-04-11", "run", 10.1, "00:49:30"), log("other", "2027-04-10", "run", 10, "00:40:00")];
        expect(resultFromLogs(race(), logs, sports)).toMatchObject({ workoutId: "race", seconds: 2970 });
        expect(resultFromLogs(race({ date: "2027-04-12" }), logs, sports)).toBeNull();
    });
    it("adds up a triathlon logged as three workouts", () => {
        const logs = [log("s", "2027-04-11", "swim", 1.5, "00:30:00"), log("b", "2027-04-11", "ride", 40, "01:15:00"), log("r", "2027-04-11", "run", 10, "00:50:00")];
        const tri = race({ sport: "Triathlon", distanceKm: null, transition1Minutes: 3, transition2Minutes: 2 });
        expect(resultFromLogs(tri, logs, sports)).toMatchObject({ seconds: 160 * 60, runSeconds: 3000, transition1Seconds: 180, workoutId: "r" });
    });
    it("compares with races over the same distance", () => {
        const done = (id: string, date: string, distanceKm: number) => race({ id, date, distanceKm, result: { seconds: 3000 } as never });
        expect(earlierRaces(race(), [done("a", "2026-01-01", 10), done("b", "2026-06-01", 10.3), done("c", "2026-07-01", 21.1), done("d", "2027-06-01", 10)]).map(r => r.id)).toEqual(["b", "a"]);
    });
});

describe("courseOver", () => {
    const lap = (km: number) => [{ distanceKm: 0, ele: 10 }, { distanceKm: km / 2, ele: 30 }, { distanceKm: km, ele: 10 }];

    it("keeps a course of about the distance, and refuses another one's", () => {
        expect(courseOver(lap(10.2), 10)).toHaveLength(3);
        for (const km of [3, 6.5, 21.1, 42.2, 0.1, 0]) expect(courseOver(lap(km), 10)).toBeNull();
        expect(courseOver([], 10)).toBeNull();
    });

    it("repeats a lap up to the distance", () => {
        const course = courseOver(lap(2.5), 10)!;
        expect(course.at(-1)!.distanceKm).toBe(10);
        expect(course.filter(p => p.ele === 30).map(p => p.distanceKm)).toEqual([1.25, 3.75, 6.25, 8.75]);
    });
});
