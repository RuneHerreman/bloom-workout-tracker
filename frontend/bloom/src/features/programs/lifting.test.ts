import { describe, expect, it } from "vitest";
import type { WorkoutTemplate } from "../templates/api.ts";
import { legExercises, liftingAdvice } from "./lifting.ts";
import { adjustTemplate, withDistance } from "./programMath.ts";
import type { ProgramDayData } from "./types.ts";

const template = (id: string, exerciseId: string, sets: number, type = "Strength", patch = {}) => ({
    id, name: id, userId: "u", exercises: [{ exerciseId, order: 1, sets: Array.from({ length: sets }, (_, i) => ({ type, order: i + 1, reps: 5, duration: null, distance: null, distanceUnit: null, ...patch })) }],
}) as unknown as WorkoutTemplate;
const templates = new Map([template("Legs", "squat", 5), template("Push", "bench", 5), template("Run", "run", 1, "Cardio")].map(x => [x.id, x]));
const legs = legExercises([{ id: "squat", targetMuscles: ["Quads", "Glutes"] }, { id: "bench", targetMuscles: ["Chest"] }]);
const day = (weekday: string, templateId: string, longRun = false): ProgramDayData => ({ weekday, templateId, longRun, fuelRehearsal: false, lighterLegs: false });

describe("lifting around hard runs", () => {
    it("swaps the leg day with another lifting day", () => {
        const advice = liftingAdvice([day("Tuesday", "Push"), day("Saturday", "Legs"), day("Sunday", "Run", true)], templates, legs)!;
        expect(advice).toMatchObject({ kind: "swap", weekday: "Saturday", with: "Tuesday", hard: "Sunday" });
        expect(liftingAdvice(advice.days, templates, legs)).toBeNull();
    });
    it("asks for fewer leg sets when no order helps, and then leaves it", () => {
        const week = [day("Monday", "Run", true), day("Tuesday", "Legs"), day("Wednesday", "Run", true), day("Thursday", "Legs"), day("Friday", "Run", true), day("Saturday", "Legs"), day("Sunday", "Legs")];
        const advice = liftingAdvice(week, templates, legs)!;
        expect(advice.kind).toBe("lighter");
        expect(advice.days.filter(d => d.lighterLegs)).toHaveLength(1);
    });
    it("says nothing with legs after the long run", () =>
        expect(liftingAdvice([day("Monday", "Legs"), day("Sunday", "Run", true)], templates, legs)).toBeNull());
});

describe("a day of the plan", () => {
    const week = { rir: null, repsDelta: 0, setDelta: 0, deload: false, cardioKm: 15, distances: [{ weekday: "Sunday", km: 15 }] };
    it("runs as far as the week asks, in the same pace", () => {
        const run = template("Long run", "run", 1, "Cardio", { distance: 10, distanceUnit: "km", duration: "01:00:00" });
        expect(adjustTemplate(run, week, day("Sunday", "Long run")).exercises[0]!.sets[0]).toMatchObject({ distance: 15, duration: "01:30:00" });
        expect(adjustTemplate(run, week, day("Tuesday", "Long run"))).toEqual(run);
    });
    it("gives intervals more or fewer repeats, as fast as they were", () => {
        const sets = [[2, "WarmUp"], ...Array.from({ length: 5 }, () => [[0.6, null], [0.2, "Recovery"]]).flat(), [1, "CoolDown"]] as [number, string | null][];
        const intervals = { id: "i", name: "i", userId: "u", exercises: [{ exerciseId: "run", order: 1, sets: sets.map(([distance, marker], i) => ({ type: "Cardio", order: i + 1, distance, distanceUnit: "km", duration: null, marker })) }] } as unknown as WorkoutTemplate;
        const at = (km: number) => withDistance(intervals, km).exercises[0]!.sets;
        expect(at(7)).toEqual(intervals.exercises[0]!.sets);
        expect(at(3.5).filter(s => !s.marker)).toHaveLength(3);
        expect(at(3.5)[0]).toMatchObject({ marker: "WarmUp", distance: 1 });
        expect(at(10).filter(s => !s.marker).map(s => s.distance)).toEqual(Array(7).fill(0.6));
        const timed = template("Timed", "run", 5, "Cardio", { duration: "00:05:00" });
        expect(withDistance(timed, 15)).toBe(timed);
    });
    it("drops a third of the leg sets only", () => {
        const lighter = { ...day("Saturday", "Legs"), lighterLegs: true };
        expect(adjustTemplate(templates.get("Legs")!, week, lighter, legs).exercises[0]!.sets).toHaveLength(3);
        expect(adjustTemplate(templates.get("Push")!, week, lighter, legs).exercises[0]!.sets).toHaveLength(5);
    });
});
