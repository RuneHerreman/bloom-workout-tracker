import { describe, expect, it } from "vitest";
import { applyPatch } from "./api.ts";
import { DEFAULT_PREFERENCES } from "./defaults.ts";
import { SETTINGS } from "./registry.ts";
import { sectionsOf, settingPath, SUBJECTS, type SubjectId } from "./subjects.ts";
import type { PreferencesPatch } from "./types.ts";

const placed = SUBJECTS.flatMap(s => s.sections.flatMap(x => x.keys));
const subject = (id: SubjectId) => SUBJECTS.find(s => s.id === id)!;
const shown = (id: SubjectId, patch: PreferencesPatch = {}) =>
    sectionsOf(subject(id), applyPatch(DEFAULT_PREFERENCES, patch)).flatMap(s => s.defs.map(d => d.key));

describe("settings by subject", () => {
    it("shows every available setting in exactly one place", () => {
        expect([...placed].sort()).toEqual(SETTINGS.filter(s => s.available).map(s => s.key).sort());
    });

    it("puts a main switch first on its own page", () => {
        for (const s of SUBJECTS.filter(x => x.main)) expect(s.sections[0].keys, s.id).toEqual([s.main]);
    });

    it("has one group without a heading, at the top: a later one would read as part of the group above it", () => {
        for (const s of SUBJECTS) expect(s.sections.slice(1).every(x => x.title), s.id).toBe(true);
    });

    it("needs only settings that exist", () => {
        const keys = new Set(SETTINGS.map(s => s.key));
        expect(SETTINGS.flatMap(s => s.needs ?? []).filter(k => !keys.has(k))).toEqual([]);
    });

    it("nutrition off leaves only its own switch on the food page", () => {
        expect(shown("food").length).toBeGreaterThan(10);
        expect(shown("food", { modules: { nutrition: false } })).toEqual(["nutrition"]);
    });

    it("hides what needs a switch that is off on the same page", () => {
        expect(shown("food", { loggingAids: { waterTracking: false } })).not.toContain("waterGoalMl");
        expect(shown("cardio", { modules: { cardio: false } })).not.toContain("vo2MaxEstimate");
        expect(shown("cardio", { modules: { everydayActivity: false } })).not.toContain("everydayInLogbook");
    });

    it("keeps what needs a switch of another page: its row says so", () => {
        expect(shown("cardio", { modules: { healthData: false } })).toContain("setHeartRate");
        expect(shown("health", { modules: { trainingScience: false } })).toContain("recoverySpeed");
    });

    it("strength sets keep their heart rate without cardio", () => {
        expect(shown("cardio", { modules: { cardio: false } })).toContain("setHeartRate");
    });

    it("working sets and warm-ups stay without weight suggestions: the session plan uses them too", () => {
        const keys = shown("training", { feedback: { adjustedWeightSuggestions: false } });
        expect(keys).toEqual(expect.arrayContaining(["loadStyle", "backOffPercent", "warmUpSets"]));
        expect(keys).not.toContain("templateWeightSuggestions");
    });

    it("links to the page a setting is on", () => {
        expect(settingPath("recoverySpeed")).toBe("/profile/preferences/health");
        expect(settingPath("nutrition")).toBe("/profile/preferences/food");
        expect(settingPath("something else")).toBe("/profile/preferences");
    });
});
