import { describe, expect, it } from "vitest";
import { planOf, swapLogged } from "./swapExercise.ts";
import { similarExercises } from "../exercises/similar.ts";
import type { LoggedExercise, LoggedSet } from "./api.ts";
import type { Exercise } from "../exercises/api.ts";

const set = (order: number, typed: Partial<LoggedSet> = {}): LoggedSet => ({
    type: "Strength", order, reps: null, weight: null, weightUnit: "kg", rir: null, duration: null, distance: null, distanceUnit: null,
    hint: { reps: 8, rir: 2, weight: 80 }, ...typed,
});
const toSet = (p: ReturnType<typeof planOf>, order: number): LoggedSet => set(order, { hint: { reps: p.reps, rir: p.rir ?? null } });
const list: LoggedExercise[] = [
    { exerciseId: "bench", order: 1, gpxData: null, sets: [set(1), set(2)], group: { letter: "A", position: 1 } },
    { exerciseId: "row", order: 2, gpxData: null, sets: [set(1)], group: { letter: "A", position: 2 } },
];

describe("swapLogged", () => {
    it("takes the place, superset, reps and RIR, never the weight", () => {
        const [swapped] = swapLogged(list, 1, "press", toSet);
        expect(swapped).toMatchObject({ exerciseId: "press", order: 1, group: { letter: "A", position: 1 } });
        expect(swapped!.sets.map(s => s.hint)).toEqual([{ reps: 8, rir: 2 }, { reps: 8, rir: 2 }]);
    });

    it("leaves done sets with the old exercise and gives the new one the rest", () => {
        const four = [{ exerciseId: "bench", order: 1, gpxData: null, sets: [set(1, { reps: 8, weight: 80 }), set(2, { reps: 8 }), set(3), set(4)] }];
        const out = swapLogged(four, 1, "press", toSet);
        expect(out.map(e => [e.exerciseId, e.order, e.sets.length])).toEqual([["bench", 1, 2], ["press", 2, 2]]);
    });
});

describe("similarExercises", () => {
    const ex = (id: string, targetMuscles: string[], type = "Strength") => ({ id, name: id, type, targetMuscles }) as Exercise;
    const bench = ex("bench", ["Chest", "Triceps"]);
    const all = [bench, ex("fly", ["Chest"]), ex("dips", ["Chest", "Triceps"]), ex("pushup", ["Chest"]),
        ex("squat", ["Quads"]), ex("skierg", ["Chest"], "Cardio")];

    it("ranks by shared muscles, then what you've logged, without what's already there", () => {
        const out = similarExercises(bench, all, new Set(), new Map([["pushup", 3]]));
        expect(out.map(e => e.id)).toEqual(["dips", "pushup", "fly"]);
        expect(similarExercises(bench, all, new Set(["dips"])).map(e => e.id)).toEqual(["fly", "pushup"]);
    });
});
