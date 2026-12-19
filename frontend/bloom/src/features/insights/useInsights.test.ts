import { describe, expect, it } from "vitest";
import type { AssociationsData, DetectableInsight, InsightData } from "./api.ts";
import { pickDetectable, pickInsights, pickRunningNeeds } from "./useInsights.ts";

const insight = (o: Partial<InsightData> = {}): InsightData => ({
    outcome: "Strength", predictor: "LaterThanUsual", effect: 4, low: 2.1, high: 5.8, unit: "Percent", better: true, step: null, stepUnit: null,
    days: 60, groupDays: 24, from: "2026-06-01", to: "2026-12-10", method: "insights-strength", topic: "CheckIn", useful: null,
    points: [], weeks: 8, steady: true, exaggeration: null, ...o,
});
const detectable = (o: Partial<DetectableInsight> = {}): DetectableInsight => ({
    outcome: "Strength", predictor: "SleepLastNight", effect: 3, unit: "Percent", step: 1, stepUnit: "Hours", topic: "Sleep", ...o,
});
const answer = (insights: InsightData[], found: DetectableInsight[]): AssociationsData =>
    ({ state: "Found", days: 60, neededDays: 20, tested: 10, insights, detectable: found, runningNeeds: [] });

const sleep = insight({ predictor: "SleepLastNight", step: 1, stepUnit: "Hours", topic: "Sleep" });
const later = insight();

describe("insights for a page (#309)", () => {
    it("keeps only the page's topic", () =>
        expect(pickInsights(answer([later, sleep], []), { topic: "Sleep" }, [])).toEqual([sleep]));
    it("keeps the outcome filter working", () => {
        const volume = insight({ outcome: "Volume" });
        expect(pickInsights(answer([later, volume], []), { outcomes: ["Volume"] }, [])).toEqual([volume]);
        expect(pickInsights(answer([later, volume], []), {}, [])).toEqual([later, volume]);
    });
    it("leaves out a muted topic", () =>
        expect(pickInsights(answer([later, sleep], []), {}, ["Sleep"])).toEqual([later]));
    it("shows the smallest link for the page's topic only", () => {
        const small = detectable({ effect: 2, predictor: "SleepThreeNights" });
        const other = detectable({ predictor: "HrvVsNormal", topic: "Hrv", step: null, stepUnit: null });
        expect(pickDetectable(answer([], [detectable(), small, other]), { topic: "Sleep" }, [])).toEqual([small]);
    });
    it("shows no smallest link for a topic that has an insight", () =>
        expect(pickDetectable(answer([sleep], [detectable()]), { topic: "Sleep" }, [])).toEqual([]));
});

describe("the nights (#322)", () => {
    const alcohol = insight({ outcome: "NightHrv", predictor: "AlcoholDayBefore", step: 10, stepUnit: "Grams", topic: "Nutrition" });
    it("only show where they're asked for, not on the pages about training or food", () => {
        expect(pickInsights(answer([later, alcohol], []), {}, [])).toEqual([later]);
        expect(pickInsights(answer([later, alcohol], []), { topic: "Nutrition" }, [])).toEqual([]);
        expect(pickInsights(answer([later, alcohol], []), { outcomes: ["NightHrv"] }, [])).toEqual([alcohol]);
        expect(pickInsights(answer([later, alcohol], []), { outcomes: ["NightSleep"] }, [])).toEqual([]);
    });
    it("leave out a muted topic and show the smallest link per night outcome", () => {
        expect(pickInsights(answer([alcohol], []), { outcomes: ["NightHrv"] }, ["Nutrition"])).toEqual([]);
        const steps = detectable({ outcome: "NightSleep", predictor: "StepsDayBefore", step: 2000, stepUnit: "Steps", topic: null });
        expect(pickDetectable(answer([], [steps, detectable()]), { outcomes: ["NightSleep"] }, [])).toEqual([steps]);
        expect(pickDetectable(answer([], [steps, detectable()]), {}, [])).toEqual([detectable()]);
    });
});

describe("what running insights need (#313)", () => {
    const needs = { ...answer([], []), runningNeeds: ["RestingHr"] };
    it("is said where running insights are shown", () =>
        expect(pickRunningNeeds(needs, { outcomes: ["RunningPace"] })).toEqual(["RestingHr"]));
    it("is not said on other pages", () => {
        expect(pickRunningNeeds(needs, {})).toEqual([]);
        expect(pickRunningNeeds(needs, { topic: "Sleep" })).toEqual([]);
    });
});
