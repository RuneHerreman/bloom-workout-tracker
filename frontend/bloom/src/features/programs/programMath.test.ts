import { describe, expect, it } from "vitest";
import { adjustTemplate, cardioGrowthIssue, countdown, maxNextKm, weekOf, weekSlots } from "./programMath.ts";
import { RACE_PRESETS } from "./presets.ts";
import { raceGoal, runningExercise } from "./raceGoal.ts";
import type { Race } from "../cardio-fuel/api.ts";
import type { Exercise } from "../exercises/api.ts";
import type { ProgramData } from "./types.ts";
import type { WorkoutTemplate } from "../templates/api.ts";

const week = { rir: null, repsDelta: 0, setDelta: 0, deload: false, cardioKm: null };
const day = (weekday: string, templateId: string | null, cardioSessionId: string | null = null, longRun = false, fuelRehearsal = false) =>
    ({ weekday, templateId, cardioSessionId, longRun, fuelRehearsal });
const program: ProgramData = {
    id: "p", name: "Push pull", repeats: false, startDate: "2026-11-30", changes: [], raceId: null, endDate: null,
    days: [day("Monday", "push"), day("Thursday", "pull")],
    weeks: [week, week, { ...week, rir: 1 }],
};
const log = (templateId: string, day: string) => ({ templateId, loggedAt: `${day}T12:00:00` });
const statuses = (slots: ReturnType<typeof weekSlots>) => slots.map(s => `${s.date} ${s.status}`);

describe("program weeks", () => {
    it("counts weeks from the start and ends unless it repeats", () => {
        expect(weekOf(program, "2026-12-14")?.number).toBe(3);
        expect(weekOf(program, "2026-12-21")).toBeNull();
        expect(weekOf({ ...program, repeats: true }, "2026-12-21")?.number).toBe(1);
        expect(weekOf(program, "2026-11-29")).toBeNull();
    });

    it("counts a logged workout once, on whatever day of the week", () => {
        const slots = weekSlots(program, "2026-12-07", [log("push", "2026-12-08"), log("push", "2026-12-09")], "2026-12-11");

        expect(statuses(slots)).toEqual(["2026-12-07 done", "2026-12-10 missed"]);
    });

    it("moves or skips only the week it was changed in", () => {
        const changed = { ...program, changes: [{ date: "2026-12-07", to: "2026-12-09" }, { date: "2026-12-10", to: null }] };

        expect(statuses(weekSlots(changed, "2026-12-07", [], "2026-12-07"))).toEqual(["2026-12-09 planned", "2026-12-10 skipped"]);
        expect(statuses(weekSlots(changed, "2026-12-14", [], "2026-12-07"))).toEqual(["2026-12-14 planned", "2026-12-17 planned"]);
    });

    it("sets the week's RIR and moves reps and sets without touching the template", () => {
        const set = { type: "Strength" as const, order: 1, reps: 8, duration: null, distance: null, distanceUnit: null, rir: 2 };
        const hold = { ...set, reps: null, duration: "00:00:30", rir: null };
        const template: WorkoutTemplate = { id: "push", userId: "u", name: "Push", exercises: [
            { exerciseId: "e", order: 1, sets: [set, { ...set, order: 2 }, { ...set, order: 3 }] },
            { exerciseId: "plank", order: 2, sets: [hold] },
        ] };

        const harder = adjustTemplate(template, { rir: 0, repsDelta: -2, setDelta: 1, deload: false, cardioKm: null });
        const deload = adjustTemplate(template, { rir: 4, repsDelta: 0, setDelta: 0, deload: true, cardioKm: null });
        const own = adjustTemplate(template, { rir: null, repsDelta: -10, setDelta: 0, deload: false, cardioKm: null });

        expect(harder.exercises[0]!.sets.map(s => [s.order, s.reps, s.rir])).toEqual([[1, 6, 0], [2, 6, 0], [3, 6, 0], [4, 6, 0]]);
        expect(harder.exercises[1]!.sets.map(s => [s.reps, s.rir])).toEqual([[null, null], [null, null]]);
        expect(deload.exercises[0]!.sets.map(s => s.rir)).toEqual([4, 4]);
        expect(own.exercises[0]!.sets.map(s => [s.reps, s.rir])).toEqual([[1, 2], [1, 2], [1, 2]]);
        expect(template.exercises[0]!.sets).toHaveLength(3);
    });
});

describe("hybrid plans", () => {
    const hybrid: ProgramData = {
        ...program, days: [day("Tuesday", "push", "easy", true, true), day("Saturday", null, "long", true)],
    };

    it("a day holds a lifting template and a run, and marks the long run and fuel rehearsal", () => {
        const [tuesday, saturday] = weekSlots(hybrid, "2026-12-07", [], "2026-12-07");

        expect(tuesday).toMatchObject({ templateId: "push", cardioSessionId: "easy", longRun: true, fuelRehearsal: true });
        expect(saturday).toMatchObject({ templateId: null, cardioSessionId: "long", fuelRehearsal: false });
    });

    it("a cardio-only day is missed when nothing was logged and done when something was", () => {
        expect(statuses(weekSlots({ ...hybrid, days: [day("Saturday", null, "long")] }, "2026-12-07", [], "2026-12-14"))).toEqual(["2026-12-12 missed"]);
        expect(statuses(weekSlots({ ...hybrid, days: [day("Saturday", null, "long")] }, "2026-12-07", [log("", "2026-12-12")], "2026-12-14"))).toEqual(["2026-12-12 done"]);
    });

    it("refuses week 2 at 34 km after 30 and offers 33", () => {
        const km = (cardioKm: number, deload = false) => ({ ...week, cardioKm, deload });

        expect(maxNextKm(30)).toBe(33);
        expect(cardioGrowthIssue([km(30), km(33)])).toBeNull();
        expect(cardioGrowthIssue([km(30), km(34)])).toEqual({ week: 2, max: 33 });
        // The week after a recovery week is held against the last hard one.
        expect(cardioGrowthIssue([km(30), km(20, true), km(34)])).toEqual({ week: 3, max: 33 });
    });

    it("every race preset stays within the cap", () => {
        for (const preset of RACE_PRESETS) expect(cardioGrowthIssue(preset.weeks), preset.id).toBeNull();
    });

    it("a plan aimed at a race ends on race day", () => {
        const aimed = { ...hybrid, raceId: "r", endDate: "2026-12-12" };

        expect(weekOf(aimed, "2026-12-14")).toBeNull();
        expect(weekSlots(aimed, "2026-12-07", [], "2026-12-07").map(s => s.date)).toEqual(["2026-12-08", "2026-12-12"]);
        expect(weekSlots({ ...aimed, endDate: "2026-12-09" }, "2026-12-07", [], "2026-12-07").map(s => s.date)).toEqual(["2026-12-08"]);
    });

    const race: Race = { id: "r", name: "Half", date: "2027-03-07", startTime: "09:00:00", sport: "Running", distanceKm: 21.1, minutes: 105, swimMinutes: null, bikeMinutes: null };
    const run = { id: "run", name: "Running", type: "Cardio" } as Exercise;

    it("the race becomes a goal with its distance and time, due on race day", () => {
        expect(runningExercise([{ id: "bench", name: "Bench", type: "Strength" } as Exercise, run])).toBe(run);
        expect(raceGoal(race, run)).toEqual({ kind: "CardioTime", target: 6300, deadline: "2027-03-07", exerciseId: "run", distanceKm: 21.1 });
        expect(raceGoal({ ...race, distanceKm: null }, run)).toBeNull();
        expect(raceGoal(race, undefined)).toBeNull();
    });

    it("counts down to the race", () => {
        expect(countdown(race, "2026-12-14")).toBe("83 days to Half");
        expect(countdown(race, "2027-03-06")).toBe("Half is tomorrow");
        expect(countdown(race, "2027-03-07")).toBe("Half is today");
    });
});
