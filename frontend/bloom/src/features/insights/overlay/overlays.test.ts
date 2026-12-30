import { describe, expect, it } from "vitest";
import { DEFAULT_PREFERENCES } from "../../settings/defaults.ts";
import type { PreferencesResponse } from "../../settings/types.ts";
import { METRICS } from "../metrics.ts";
import { lastDay, OVERLAYS, overlayBuckets, overlaysFor } from "./overlays.ts";

const def = (key: string) => OVERLAYS.find(o => o.key === key)!;
const keys = (page: Parameters<typeof overlaysFor>[0], p: PreferencesResponse = DEFAULT_PREFERENCES) => {
    const { suggested, others } = overlaysFor(page, p);
    return { suggested: suggested.map(o => o.key), all: [...suggested, ...others].map(o => o.key) };
};
const without = (module: keyof PreferencesResponse["modules"]): PreferencesResponse =>
    ({ ...DEFAULT_PREFERENCES, modules: { ...DEFAULT_PREFERENCES.modules, [module]: false } });
const heart = (days: [string, number][]) => ({ activity: [], sleep: [], heartRate: [], heart: days.map(([date, restingHr]) => ({ date, source: "Garmin", restingHr, hrvRmssdMs: null })) });
const period = (from: string, to: string, bucket: "Day" | "Week" | "Month") => ({ from, to, bucket });

describe("what can lie behind a graph", () => {
    it("starts with what makes sense there", () => {
        expect(keys("sleep").suggested).toEqual(["hrv", "resting-hr", "load"]);
        expect(keys("weight").suggested).toEqual(["calories", "energy-balance", "steps"]);
        expect(keys("volume").suggested).toEqual(["weight", "sleep", "protein"]);
        expect(keys("cardio").suggested).toEqual(["resting-hr", "vo2-max"]);
    });

    it("never offers the page's own metric, and every other one once", () => {
        for (const { key } of METRICS) {
            const { all } = keys(key);
            expect(all).not.toContain(key);
            expect(new Set(all).size).toBe(all.length);
            expect(all).toHaveLength(OVERLAYS.filter(o => o.key !== key).length);
        }
    });

    it("leaves out what is switched off", () => {
        expect(keys("sleep", without("nutrition")).all).not.toContain("calories");
        expect(keys("sleep", without("trainingScience")).suggested).toEqual(["hrv", "resting-hr"]);
        expect(keys("weight", without("healthData")).all).not.toContain("sleep");
        expect(keys("volume", without("cardio")).all).not.toContain("cardio");
        const off = { ...DEFAULT_PREFERENCES, feedback: { ...DEFAULT_PREFERENCES.feedback, energyBalance: false, expenditureEstimate: false } };
        expect(keys("weight", off).all).not.toEqual(expect.arrayContaining(["energy-balance"]));
        expect(keys("weight", off).all).not.toEqual(expect.arrayContaining(["expenditure"]));
    });

    it("hides weight and calories with the sensitive numbers", () => {
        expect(OVERLAYS.filter(o => o.sensitive).map(o => o.key)).toEqual(["weight", "calories", "expenditure", "energy-balance"]);
    });
});

describe("its values on the graph's own buckets", () => {
    it("has no value on a day without data, so the line breaks there", () => {
        expect(overlayBuckets(def("resting-hr"), heart([["2026-12-01", 52], ["2026-12-03", 54]]), period("2026-12-01", "2026-12-03", "Day")))
            .toEqual([{ start: "2026-12-01", value: 52 }, { start: "2026-12-02", value: null }, { start: "2026-12-03", value: 54 }]);
    });

    it("averages days into weeks", () => {
        expect(overlayBuckets(def("resting-hr"), heart([["2026-12-07", 50], ["2026-12-09", 54], ["2026-12-14", 60]]), period("2026-12-07", "2026-12-15", "Week")))
            .toEqual([{ start: "2026-12-07", value: 52 }, { start: "2026-12-14", value: 60 }]);
    });

    it("keeps what the server summed for a week that starts before the period", () => {
        const series = { points: [{ start: "2026-12-07", workouts: 3 }, { start: "2026-12-14", workouts: 2 }] };
        expect(overlayBuckets(def("workouts"), series, period("2026-12-09", "2026-12-16", "Week")).map(b => b.value)).toEqual([3, 2]);
    });

    it("adds active minutes up per week, and shows a month as its average week", () => {
        const days = { days: Array.from({ length: 14 }, (_, i) => ({ date: `2026-12-${String(i + 7).padStart(2, "0")}`, guideline: 20 })), logged: [] };
        expect(overlayBuckets(def("active-minutes"), days, period("2026-12-07", "2026-12-20", "Week")).map(b => b.value)).toEqual([140, 140]);
        expect(overlayBuckets(def("active-minutes"), days, period("2026-12-07", "2026-12-20", "Month"))[0].value).toBeCloseTo(140);
    });

    it("lets a weight trend stand for a week after its weigh-in, not longer", () => {
        const weighIns = [{ date: "2026-12-01", weightKg: 80, bodyFatPct: null }, { date: "2026-12-12", weightKg: 80, bodyFatPct: null }];
        const values = overlayBuckets(def("weight"), weighIns, period("2026-12-01", "2026-12-12", "Day")).map(b => b.value);
        expect(values.slice(0, 7)).toEqual(Array(7).fill(80));
        expect(values.slice(7, 11)).toEqual([null, null, null, null]);
        expect(values[11]).toBeCloseTo(80);
    });

    it("gives each day of a week that week's expenditure", () => {
        const data = { weeks: [{ weekStart: "2026-12-07", expenditureKcal: 2400 }, { weekStart: "2026-12-14", expenditureKcal: null }] };
        expect(overlayBuckets(def("expenditure"), data, period("2026-12-12", "2026-12-15", "Day")).map(b => b.value)).toEqual([2400, 2400, null, null]);
    });

    it("has nothing to show for a source that is off", () => {
        for (const key of ["load", "expenditure"])
            expect(overlayBuckets(def(key), null, period("2026-12-01", "2026-12-02", "Day")).every(b => b.value === null)).toBe(true);
    });

    it("ends with the graph, never after today", () => {
        expect(lastDay(["2026-12-14", "2026-12-21"], "Week", "2026-12-30")).toBe("2026-12-27");
        expect(lastDay(["2026-12-21", "2026-12-28"], "Week", "2026-12-30")).toBe("2026-12-30");
    });
});
