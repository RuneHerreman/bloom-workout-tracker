import { describe, expect, it } from "vitest";
import type { Exercise } from "../../features/exercises/api.ts";
import { sportIcon } from "./sportIcon.ts";

const icon = (name: string, discipline: Exercise["discipline"] = null) => sportIcon({ name, discipline }).displayName;

describe("sportIcon", () => {
    it.each([
        ["Indoor Snowboarding", "Snowboard"], ["Ski Erg", "Ski"], ["Cross Country Skiing", "Ski"], ["Ice Skating", "IceSkate"], ["Ice Hockey", "Hockey"],
        ["Table Tennis", "Padel"], ["Tennis", "Tennis"], ["Stair Climber", "Stairs"], ["Climbing", "MountainFlag"], ["Kickboxing", "MartialArts"], ["Boxing", "BoxingGlove"],
        ["Stand Up Paddleboarding", "Surf"], ["Waterpolo", "Swim"], ["Sled Push", "Dumbbell"], ["Assault Bike", "Bike"], ["Skateboarding", "Skateboard"], ["Jump Rope", "Jump"],
    ])("%s", (name, expected) => expect(icon(name)).toBe(expected));

    it("knows a sport you named yourself", () => {
        expect(icon("Voetbal met vrienden")).toBe("Soccer");
        expect(icon("snowboard trip")).toBe("Snowboard");
    });

    it("falls back to the discipline, then to a pulse", () => {
        expect(icon("Interval Run", "Run")).toBe("Run");
        expect(icon("Hiking", "Hike")).toBe("Hiking");
        expect(icon("Skill work")).toBe("Activity");
    });
});
