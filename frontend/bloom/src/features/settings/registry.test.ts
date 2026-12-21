import { describe, expect, it } from "vitest";
import { applyPatch, withDefaults } from "./api.ts";
import { DEFAULT_PREFERENCES } from "./defaults.ts";
import { FOOD_REGIONS } from "./foodRegions.ts";
import { SETTINGS, SETTING_GROUPS, isOn, patchFor, readSetting } from "./registry.ts";

const allKeys = Object.entries(DEFAULT_PREFERENCES)
    .flatMap(([group, values]) => Object.keys(values).map(key => `${group}.${key}`))
    // Muted topics are changed from an insight's "dismiss", the dashboard from its own settings sheet: not from a switch.
    .filter(k => k !== "feedback.mutedInsightTopics" && !k.startsWith("dashboard."));

describe("settings registry", () => {
    it("has exactly one entry for every setting", () => {
        const registered = SETTINGS.map(s => `${s.group}.${s.key}`);
        expect(new Set(registered).size).toBe(registered.length);
        expect([...registered].sort()).toEqual([...allKeys].sort());
    });

    it("puts every setting in a known group", () => {
        const groups = new Set(SETTING_GROUPS.map(g => g.group));
        expect(SETTINGS.every(s => groups.has(s.group))).toBe(true);
    });

    it("defaults: everything on except recap emails, the check-in, adjusted suggestions and weights on templates", () => {
        const optIn = ["feedback.peerComparison", "notifications.weeklyRecapEmail", "notifications.monthlyRecapEmail", "notifications.yearInReviewEmail", "notifications.checkInEmail", "notifications.connectionProblems",
            "prompts.readinessCheckIn", "prompts.fuelRating", "feedback.adjustedWeightSuggestions", "feedback.stepAdjustedTargets", "loggingAids.describeMeal", "privacy.hideSensitiveNumbers",
            "feedback.fillHeartRateGaps", "feedback.setHeartRate", "feedback.templateWeightSuggestions", "feedback.unusualNights"];
        for (const def of SETTINGS) {
            const value = readSetting(DEFAULT_PREFERENCES, def);
            const on = isOn(def, value);
            expect(on, `${def.group}.${def.key}`).toBe(!optIn.includes(`${def.group}.${def.key}`));
        }
    });

    it("recovery speed: Normal by default, Faster, Normal or Slower", () => {
        expect(DEFAULT_PREFERENCES.feedback.recoverySpeed).toBe("Normal");
        const def = SETTINGS.find(s => s.key === "recoverySpeed")!;
        expect(def.options!.map(o => o.value)).toEqual(["Faster", "Normal", "Slower"]);
        expect(patchFor(def, "Faster")).toEqual({ feedback: { recoverySpeed: "Faster" } });
    });

    it("food timeline: 06:00 to 23:00 by default", () => {
        expect([DEFAULT_PREFERENCES.loggingAids.foodTimelineFrom, DEFAULT_PREFERENCES.loggingAids.foodTimelineTo]).toEqual([6, 23]);
    });

    it("food region: Bloom default, and every pickable region is a known country", () => {
        expect(DEFAULT_PREFERENCES.loggingAids.foodCountry).toBe("");
        const def = SETTINGS.find(s => s.key === "foodCountry")!;
        expect(def.options!.slice(1).map(o => o.value)).toEqual(FOOD_REGIONS.map(r => r.tag));
        expect(patchFor(def, "en:france")).toEqual({ loggingAids: { foodCountry: "en:france" } });
    });

    it("patches one setting without touching the others", () => {
        const def = SETTINGS.find(s => s.key === "cardio")!;
        const next = applyPatch(DEFAULT_PREFERENCES, patchFor(def, false));
        expect(next.modules.cardio).toBe(false);
        expect(next.modules.leaderboard).toBe(true);
        expect(DEFAULT_PREFERENCES.modules.cardio).toBe(true);
    });
});

describe("withDefaults", () => {
    it("fills a group an older cached copy doesn't have, and keeps what it has", () => {
        const cached = structuredClone(DEFAULT_PREFERENCES) as Partial<typeof DEFAULT_PREFERENCES>;
        delete cached.dashboard;
        cached.modules!.nutrition = false;
        const filled = withDefaults(cached as typeof DEFAULT_PREFERENCES);
        expect(filled.dashboard).toEqual(DEFAULT_PREFERENCES.dashboard);
        expect(filled.modules.nutrition).toBe(false);
    });
});
