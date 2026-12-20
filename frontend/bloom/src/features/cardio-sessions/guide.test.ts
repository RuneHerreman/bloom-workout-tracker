import { describe, expect, it } from "vitest";
import type { Session, Step } from "./api.ts";
import { flatten, secondsLeft } from "./guide.ts";

const step = (endsBy: Step["endsBy"], amount: number): Step => ({ kind: "Work", endsBy, amount, target: "None", targetValue: null });
const session: Pick<Session, "blocks"> = {
    blocks: [{ repeats: 1, steps: [step("Time", 60)] }, { repeats: 3, steps: [step("Distance", 1000), step("Time", 30)] }],
};

describe("flatten", () => {
    it("unrolls repeats and numbers them", () => {
        const steps = flatten(session);
        expect(steps).toHaveLength(7);
        expect(steps[3]).toMatchObject({ rep: 2, reps: 3 });
        expect(steps[0]).toMatchObject({ rep: 1, reps: 1 });
    });
});

describe("secondsLeft", () => {
    it("counts a time step down and never goes below zero", () => {
        expect(secondsLeft(step("Time", 60), 10.4)).toBe(50);
        expect(secondsLeft(step("Time", 60), 75)).toBe(0);
    });
    it("is null for a distance step", () => expect(secondsLeft(step("Distance", 1000), 5)).toBeNull());
});
