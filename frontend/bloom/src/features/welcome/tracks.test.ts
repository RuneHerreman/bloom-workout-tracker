import { describe, expect, it } from "vitest";
import { DEFAULT_PREFERENCES } from "../settings/defaults.ts";
import type { Preferences } from "../settings/types.ts";
import { modulesFor, trains, type Track } from "./tracks.ts";

const picked = (...tracks: Track[]) => modulesFor(new Set(tracks));
const modules = (...tracks: Track[]) => ({ ...DEFAULT_PREFERENCES.modules, ...picked(...tracks) }) as Preferences["modules"];

describe("modulesFor", () => {
    it("keeps everything when everything is picked", () => {
        expect(Object.values(picked("strength", "cardio", "food", "health"))).not.toContain(false);
    });

    it("hides cardio, food and health for someone who only lifts", () => {
        expect(picked("strength")).toEqual({ cardio: false, nutrition: false, healthData: false, programs: true, trainingScience: true, leaderboard: true });
    });

    it("hides everything about training for someone who only tracks food", () => {
        expect(picked("food")).toEqual({ cardio: false, nutrition: true, healthData: false, programs: false, trainingScience: false, leaderboard: false });
    });
});

describe("trains", () => {
    it("is true for lifting or cardio", () => {
        expect(trains(modules("strength"))).toBe(true);
        expect(trains(modules("cardio"))).toBe(true);
    });
    it("is false for only food and health", () => expect(trains(modules("food", "health"))).toBe(false));
});
