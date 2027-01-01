import { describe, expect, it } from "vitest";
import { adjustTemplate, blockMondays, cardioGrowthIssue, countdown, maxNextKm, partlyText, weekOf, weekSlots as slotsOf } from "./programMath.ts";
import { sessionPlans, type SessionPlans } from "./sessionMatch.ts";
import { RACE_PRESETS } from "./presets.ts";
import { raceGoal, runningExercise } from "./raceGoal.ts";
import type { Race } from "../cardio-fuel/api.ts";
import type { Exercise } from "../exercises/api.ts";
import type { ProgramData } from "./types.ts";
import type { WorkoutTemplate } from "../templates/api.ts";

/** Without templates to hold them against, a workout that matches is all of it. */
const weekSlots = (p: ProgramData, date: string, logs: Parameters<typeof slotsOf>[2], today: string, plans: SessionPlans = sessionPlans([], [])) => slotsOf(p, date, logs, today, plans);

const week = { rir: null, repsDelta: 0, setDelta: 0, deload: false, cardioKm: null };
const day = (weekday: string, templateId: string, longRun = false, fuelRehearsal = false) =>
    ({ weekday, templateId, longRun, fuelRehearsal, lighterLegs: false });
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

    it("falls behind the calendar from the week it was picked up in after being sick", () => {
        const back = { ...program, shifts: [{ from: "2026-12-14", weeks: 1 }] };
        expect(["2026-12-07", "2026-12-14", "2026-12-20", "2026-12-21"].map(d => weekOf(back, d)?.number)).toEqual([2, 2, 2, 3]);
        expect(weekOf(back, "2026-12-28")).toBeNull();
    });

    it("finds the Monday of every week of the block", () => {
        expect(blockMondays(program, "2026-12-07")).toEqual(["2026-11-30", "2026-12-07", "2026-12-14"]);
        expect(blockMondays({ ...program, repeats: true }, "2026-12-28")).toEqual(["2026-12-21", "2026-12-28", "2027-01-04"]);
        // Better this week, picked up again from the next: week 2 is still to come.
        const back = { ...program, shifts: [{ from: "2026-12-21", weeks: 2 }] };
        expect(blockMondays(back, "2026-12-14")).toEqual(["2026-11-30", "2026-12-21", "2026-12-14"]);
        expect(blockMondays(back, "2026-12-21")).toEqual(["2026-11-30", "2026-12-21", "2026-12-28"]);
    });

    it("counts a logged workout once, on whatever day of the week", () => {
        const slots = weekSlots(program, "2026-12-07", [log("push", "2026-12-08"), log("push", "2026-12-09")], "2026-12-11");

        expect(statuses(slots)).toEqual(["2026-12-07 done", "2026-12-10 missed"]);
    });

    it("doesn't tick a workout off for everyday activity, even without a template on its day", () => {
        const ride = { templateId: null, loggedAt: "2026-12-07T08:00:00", kind: "Everyday" as const };

        expect(statuses(weekSlots(program, "2026-12-07", [ride], "2026-12-07"))).toEqual(["2026-12-07 planned", "2026-12-10 planned"]);
        expect(statuses(weekSlots(program, "2026-12-07", [{ ...ride, kind: "Workout" as const }], "2026-12-07"))[0]).toBe("2026-12-07 done");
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
        ...program, days: [day("Tuesday", "push", true, true), day("Saturday", "long-run", true)],
    };

    it("marks the long run and fuel rehearsal", () => {
        const [tuesday, saturday] = weekSlots(hybrid, "2026-12-07", [], "2026-12-07");

        expect(tuesday).toMatchObject({ templateId: "push", longRun: true, fuelRehearsal: true });
        expect(saturday).toMatchObject({ templateId: "long-run", fuelRehearsal: false });
    });

    it("a day is done by its template, or by a workout without one that day (an imported run)", () => {
        const saturday = { ...hybrid, days: [day("Saturday", "long-run")] };
        expect(statuses(weekSlots(saturday, "2026-12-07", [], "2026-12-14"))).toEqual(["2026-12-12 missed"]);
        expect(statuses(weekSlots(saturday, "2026-12-07", [log("", "2026-12-12")], "2026-12-14"))).toEqual(["2026-12-12 done"]);
        expect(statuses(weekSlots(saturday, "2026-12-07", [log("push", "2026-12-12")], "2026-12-14"))).toEqual(["2026-12-12 missed"]);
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

    it("a plan aimed at a race ends the day before it: race day is the race", () => {
        const aimed = { ...hybrid, raceId: "r", endDate: "2026-12-12" };

        expect(weekOf(aimed, "2026-12-14")).toBeNull();
        expect(weekSlots(aimed, "2026-12-07", [], "2026-12-07").map(s => s.date)).toEqual(["2026-12-08"]);
        expect(weekSlots({ ...aimed, endDate: "2026-12-13" }, "2026-12-07", [], "2026-12-07").map(s => s.date)).toEqual(["2026-12-08", "2026-12-12"]);
        expect(weekSlots({ ...aimed, endDate: "2026-12-09" }, "2026-12-07", [], "2026-12-07").map(s => s.date)).toEqual(["2026-12-08"]);
    });

    const race: Race = { id: "r", name: "Half", date: "2027-03-07", startTime: "09:00:00", sport: "Running", distanceKm: 21.1, minutes: 105, swimMinutes: null, bikeMinutes: null,
        transition1Minutes: null, transition2Minutes: null, swimKm: null, bikeKm: null, runKm: null, effort: "AllOut", course: null, result: null };
    const run = { id: "run", name: "Running", type: "Cardio" } as Exercise;

    it("the goal hangs on the run that's logged most, not on the first one in the list", () => {
        const runs = ["Interval Run", "Outdoor Run", "Trail Run"].map(name => ({ id: name, name, type: "Cardio", discipline: "Run" }) as Exercise);
        const bike = { id: "bike", name: "Trunk twist run", type: "Cardio", discipline: "Ride" } as Exercise;
        const logged = (id: string) => ({ exercises: [{ exerciseId: id, order: 1, gpxData: null, sets: [] }] });

        expect(runningExercise([bike, ...runs], [])?.name).toBe("Outdoor Run");
        expect(runningExercise([bike, ...runs], [logged("Trail Run"), logged("bike"), logged("bike")])?.name).toBe("Trail Run");
        // A run to work is everyday activity: it doesn't count towards a time goal either.
        expect(runningExercise(runs, [{ ...logged("Trail Run"), kind: "Everyday" }])?.name).toBe("Outdoor Run");
    });

    it("the race becomes a goal with its distance and time, due on race day", () => {
        expect(runningExercise([{ id: "bench", name: "Bench", type: "Strength" } as Exercise, run], [])).toBe(run);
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

describe("which workout did a planned one", () => {
    const set = { order: 1, reps: null, duration: null, distance: null, distanceUnit: null };
    const km = (distance: number) => ({ ...set, type: "Cardio" as const, distance, distanceUnit: "Km" as const });
    const minutes = (n: number) => ({ ...set, type: "Cardio" as const, duration: `00:${n}:00` });
    const lift = { ...set, type: "Strength" as const, reps: 8 };
    const template = (id: string, ...exercises: [string, (typeof lift | ReturnType<typeof km> | ReturnType<typeof minutes>)[]][]) =>
        ({ id, userId: "u", name: id, exercises: exercises.map(([exerciseId, sets], i) => ({ exerciseId, order: i + 1, sets })) }) as WorkoutTemplate;
    const plans = sessionPlans(
        [template("long", ["outdoor", [km(12)]]), template("tempo", ["outdoor", [minutes(50)]]), template("push", ["bench", [lift]]), template("brick", ["bike", [km(30)]], ["outdoor", [km(5)]])],
        [{ id: "outdoor", discipline: "Run" }, { id: "trail", discipline: "Run" }, { id: "bike", discipline: "Ride" }, { id: "bench", discipline: null }]);
    const MONDAY = "2026-12-07";
    const on = (templateId: string, more: Partial<ProgramData> = {}): ProgramData => ({ ...program, days: [day("Monday", templateId)], ...more });
    const did = (exerciseId: string, sets: object[], more: object = {}) =>
        ({ id: "w", loggedAt: `${MONDAY}T12:00:00`, exercises: [{ exerciseId, sets }], ...more }) as Parameters<typeof slotsOf>[2][number];
    const status = (p: ProgramData, ...logs: Parameters<typeof slotsOf>[2]) => weekSlots(p, MONDAY, logs, "2026-12-08", plans)[0]!.status;

    it("curls aren't the long run, and a run isn't push day", () => {
        expect(status(on("long"), did("bench", [lift]))).toBe("missed");
        expect(status(on("push"), did("outdoor", [km(12)]))).toBe("missed");
        expect(status(on("push"), did("bench", [lift]))).toBe("done");
        expect(status(on("long"), did("bike", [km(40)]))).toBe("missed");
    });

    it("any run counts for a run: done from 80%, partly from half, below that not at all", () => {
        expect(status(on("long"), did("trail", [km(9.6)]))).toBe("done");
        expect(status(on("long"), did("trail", [km(9.5)]))).toBe("partly");
        expect(status(on("long"), did("trail", [km(3), km(3)]))).toBe("partly");
        expect(status(on("long"), did("trail", [km(5.9)]))).toBe("missed");
        expect(status(on("tempo"), did("outdoor", [minutes(30)]))).toBe("partly");
    });

    it("says how far a partly done one got", () => {
        const [slot] = weekSlots(on("long"), MONDAY, [did("trail", [{ ...km(5), distanceUnit: "Miles" }])], "2026-12-08", plans);
        expect(partlyText(slot!)).toBe("8/12 km");
    });

    it("the session's own template counts however short, and a swap to another sport is done", () => {
        expect(status(on("long"), did("outdoor", [km(3)], { templateId: "long" }))).toBe("partly");
        expect(status(on("long"), did("bike", [km(40)], { templateId: "long" }))).toBe("done");
    });

    it("half a ride-and-run is partly done", () => {
        expect(status(on("brick"), did("bike", [km(30)]))).toBe("partly");
    });

    it("takes that day's closest run when there are two", () => {
        const [slot] = weekSlots(on("long"), MONDAY, [did("trail", [km(7)], { id: "short" }), did("outdoor", [km(12)], { id: "right" })], "2026-12-08", plans);
        expect(slot).toMatchObject({ status: "done", workoutId: "right" });
    });

    it("a link by hand wins: another day's run, or none at all", () => {
        const run = did("trail", [km(12)]);
        const later = did("trail", [km(12)], { id: "late", loggedAt: "2026-12-09T12:00:00" });

        expect(status(on("long", { links: [{ date: MONDAY, workoutId: null }] }), run)).toBe("missed");
        expect(status(on("long", { links: [{ date: MONDAY, workoutId: "late" }] }), later)).toBe("done");
        // The linked workout was deleted: the day finds its own again.
        expect(status(on("long", { links: [{ date: MONDAY, workoutId: "gone" }] }), run)).toBe("done");
    });
});
