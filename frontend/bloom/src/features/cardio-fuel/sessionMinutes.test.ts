import { describe, expect, it } from "vitest";
import { sessionMinutes } from "./sessionMinutes.ts";

const run = (duration: string | null, distance: number | null) => ({ exerciseId: "run", sets: [{ type: "Cardio", duration, distance, distanceUnit: "km" }] });

describe("session minutes", () => {
    it("takes the planned duration", () => {
        expect(sessionMinutes([run("01:30:00", 18)])).toBe(90);
    });

    it("works out a distance from your pace", () => {
        const history = [{ exercises: [run("00:50:00", 10)] }, { exercises: [run("01:00:00", 10)] }, { exercises: [run("00:55:00", 10)] }];
        expect(sessionMinutes([run(null, 18)], history)).toBe(99);
        expect(sessionMinutes([run(null, 18)])).toBeNull();
    });

    it("ignores strength sets", () => {
        expect(sessionMinutes([{ exerciseId: "squat", sets: [{ type: "Strength" }] }])).toBeNull();
    });
});
