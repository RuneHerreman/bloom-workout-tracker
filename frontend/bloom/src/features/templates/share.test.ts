import { describe, expect, it } from "vitest";
import { buildShareFile, readShareFile, MAX_SHARE_BYTES } from "./share.ts";
import type { WorkoutTemplate } from "./api.ts";
import type { Exercise } from "../exercises/api.ts";

const template: WorkoutTemplate = {
    id: "t1", userId: "me", name: "Push Day",
    exercises: [{
        exerciseId: "c1", order: 1, note: "slow", gear: ["Belt"], group: { letter: "A", position: 1 }, loadStyle: "SameRir", backOffPercent: null,
        sets: [{ type: "Strength", order: 1, reps: 8, rir: 2, duration: null, distance: null, distanceUnit: null, marker: "WarmUp" }],
    }],
};
const mine: Exercise = { id: "c1", name: "Zercher", description: "Elbows", type: "Strength", isCustom: true, targetMuscles: ["Quads"] };

describe("share a template", () => {
    it("holds the template and its custom exercises, and nothing of yours", () => {
        const file = buildShareFile(template, { c1: mine });

        expect(file.exercises).toEqual(template.exercises);
        expect(file.customExercises[0]?.exercise.name).toBe("Zercher");
        const json = JSON.stringify(file);
        expect(json).not.toContain("userId");
        expect(json).not.toContain("t1");
    });

    it.each([
        ["not JSON", "nope", "isn't a Bloom template"],
        ["another file", "{}", "isn't a Bloom template"],
        ["a newer version", '{"format":"bloom.template","version":2}', "newer version"],
        ["too large", " ".repeat(MAX_SHARE_BYTES + 1), "too large"],
    ])("rejects %s", async (_, content, message) => {
        await expect(readShareFile(new File([content], "x.json"))).rejects.toThrow(message);
    });
});
