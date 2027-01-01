import { expect, it, vi } from "vitest";
import { createTemplate, updateTemplate } from "./api.ts";

const sent = vi.hoisted(() => [] as { exercises: { sets: { distanceUnit: string | null }[] }[] }[]);
vi.mock("../../assets/js/data/apiClient.ts", async original => ({
    ...await original<object>(), fetchFromServer: async (_path: string, _method: string, body: never) => { sent.push(body); return { workoutTemplateId: "t" }; },
}));

// The editor's new cardio set says "km"; the API refuses anything but "Km" and "Miles".
it("spells a template's units the way the API takes them", async () => {
    const exercises = [{ exerciseId: "run", order: 1, sets: [{ type: "Cardio" as const, order: 1, reps: null, duration: null, distance: 5, distanceUnit: "km" as const }] }];
    await createTemplate("Run", exercises);
    await updateTemplate("t", "Run", exercises);
    expect(sent.map(b => b.exercises[0]!.sets[0]!.distanceUnit)).toEqual(["Km", "Km"]);
});
