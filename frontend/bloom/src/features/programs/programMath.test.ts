import { describe, expect, it } from "vitest";
import { adjustTemplate, weekOf, weekSlots } from "./programMath.ts";
import type { ProgramData } from "./types.ts";
import type { WorkoutTemplate } from "../templates/api.ts";

const week = { rir: null, repsDelta: 0, setDelta: 0, deload: false };
const program: ProgramData = {
    id: "p", name: "Push pull", repeats: false, startDate: "2026-11-30", changes: [],
    days: [{ weekday: "Monday", templateId: "push" }, { weekday: "Thursday", templateId: "pull" }],
    weeks: [week, week, { rir: 1, repsDelta: 0, setDelta: 0, deload: false }],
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

        const harder = adjustTemplate(template, { rir: 0, repsDelta: -2, setDelta: 1, deload: false });
        const deload = adjustTemplate(template, { rir: 4, repsDelta: 0, setDelta: 0, deload: true });
        const own = adjustTemplate(template, { rir: null, repsDelta: -10, setDelta: 0, deload: false });

        expect(harder.exercises[0]!.sets.map(s => [s.order, s.reps, s.rir])).toEqual([[1, 6, 0], [2, 6, 0], [3, 6, 0], [4, 6, 0]]);
        expect(harder.exercises[1]!.sets.map(s => [s.reps, s.rir])).toEqual([[null, null], [null, null]]);
        expect(deload.exercises[0]!.sets.map(s => s.rir)).toEqual([4, 4]);
        expect(own.exercises[0]!.sets.map(s => [s.reps, s.rir])).toEqual([[1, 2], [1, 2], [1, 2]]);
        expect(template.exercises[0]!.sets).toHaveLength(3);
    });
});
