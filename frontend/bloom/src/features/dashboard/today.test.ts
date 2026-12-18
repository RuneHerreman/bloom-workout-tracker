import { describe, expect, it } from "vitest";
import type { HealthData, ReadinessData, ReadinessSignalData } from "../health/api.ts";
import { hasToday, hours, readinessReasons, todayFacts } from "./today.ts";

const signal = (key: ReadinessSignalData["signal"], over: Partial<ReadinessSignalData> = {}): ReadinessSignalData => ({
    signal: key, source: "Oura", state: "Within", baseline: "Stable", days: 60, latest: 50, weekMean: 52, low: 48, high: 56, reason: `${key} reason`, note: null, ...over,
});
const readiness = (over: Partial<ReadinessData> = {}): ReadinessData => ({
    date: "2026-12-10", state: "Normal", baseline: "Stable", reasons: ["a", "b", "c"],
    signals: [signal("Hrv"), signal("RestingHr"), signal("Sleep", { latest: 450, weekMean: 440 })], variation: null, ...over,
});
const day: HealthData = {
    activity: [{ date: "2026-12-10", source: "Garmin", steps: 6412, activeKcal: null, distanceM: null, floors: null, activeMinutes: null }],
    sleep: [
        { date: "2026-12-10", source: "Oura", startUtc: "", endUtc: "", utcOffsetMinutes: 0, asleepMin: 430, awakeMin: null, lightMin: null, deepMin: null, remMin: null, efficiencyPct: null, score: null, bedtime: "23:00:00", wakeTime: "07:00:00" },
        { date: "2026-12-10", source: "Oura", startUtc: "", endUtc: "", utcOffsetMinutes: 0, asleepMin: 25, awakeMin: null, lightMin: null, deepMin: null, remMin: null, efficiencyPct: null, score: null, bedtime: "23:00:00", wakeTime: "07:00:00" },
    ],
    heart: [], heartRate: [],
};
const nothing: HealthData = { activity: [], sleep: [], heart: [], heartRate: [] };

describe("today", () => {
    it("shows last night with naps, HRV, resting heart rate and steps", () => {
        expect(todayFacts(day, readiness()).map(f => [f.label, f.value, f.note])).toEqual([
            ["Sleep", "7 h 35 min", "week normal"], ["HRV", "52 ms", "normal"], ["Resting heart rate", "52 bpm", "normal"], ["Steps", "6,412", "so far"],
        ]);
    });

    it("says what's missing", () => {
        const facts = todayFacts(nothing, readiness({ signals: [signal("Hrv"), signal("RestingHr", { source: null, state: null, baseline: "NoData", weekMean: null, latest: null }), signal("Sleep", { latest: null })] }));
        expect(facts.map(f => [f.value, f.note])).toEqual([[null, "not in yet"], ["52 ms", "normal"], [null, "no data"], [null, "not in yet"]]);
        expect(hasToday(facts)).toBe(true);
    });

    it("shows the night before until today's is in", () => {
        const [sleep] = todayFacts(nothing, null, day);
        expect([sleep.value, sleep.note]).toEqual(["7 h 35 min", "night before"]);
    });

    it("without readiness (switched off) keeps sleep and steps", () => {
        expect(todayFacts(day, null).map(f => f.label)).toEqual(["Sleep", "Steps"]);
        expect(hasToday(todayFacts(nothing, null))).toBe(false);
    });

    it("counts the days while the baseline builds", () => {
        const facts = todayFacts(nothing, readiness({ signals: [signal("Hrv", { state: null, baseline: "Building", days: 9, weekMean: null })] }));
        expect(facts[1]).toEqual({ label: "HRV", value: "50 ms", note: "baseline: day 9 of 14" });
    });

    it("gives the server's reasons when something is off, one line when nothing is, and notes always", () => {
        expect(readinessReasons(readiness({ state: "Low" }))).toEqual(["a", "b", "c"]);
        // Day-to-day swings are one more reason, and only when above the usual.
        const swings = (state: "Above" | "Within") => readinessReasons(readiness({ state: "Low", variation: { state, cv: 12.4, usual: 3.1, reason: "x" } }));
        expect(swings("Above")).toEqual(["a", "b", "c", "HRV is more up and down than usual: 12.4% from day to day over the last 7 days, normally about 3.1%."]);
        expect(swings("Within")).toEqual(["a", "b", "c"]);
        const normal = readinessReasons(readiness({ signals: [signal("Hrv", { note: "HRV now comes from Garmin." }), signal("Sleep")] }));
        expect(normal).toEqual(["Nothing is off: HRV and sleep compared with your own normal.", "HRV now comes from Garmin."]);
    });

    it("rounds to whole minutes before splitting hours", () => {
        expect(hours(419.6)).toBe("7 h 00 min");
    });
});
