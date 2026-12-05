import { describe, expect, it } from "vitest";
import type { GetHealthDataOutput } from "../../assets/js/data/apiTypes.ts";
import { buildMetric, fetchWindow, formatHours, hasHealthData, isoDate, sleepDetails, sourceLabel, STEPS_GOAL } from "./healthSeries.ts";
import type { Range } from "./analysis.ts";

const DAY = 86_400_000;
const end = new Date(2025, 5, 30, 15, 0);
const range = (days: number): Range => ({ start: new Date(end.getTime() - days * DAY), end, days });
const dateBack = (n: number) => isoDate(new Date(end.getFullYear(), end.getMonth(), end.getDate() - n));

const empty: GetHealthDataOutput = { activity: [], sleep: [], heart: [] };

function steps(days: number, value = (i: number) => 8000 + i * 10, source = "Garmin"): GetHealthDataOutput {
    return {
        ...empty,
        activity: Array.from({ length: days }, (_, i) => ({
            date: dateBack(days - 1 - i), source, steps: value(i), activeKcal: null, distanceM: null, floors: null, activeMinutes: null,
        })),
    };
}

describe("buildMetric", () => {
    it("gives 60 days of data one point per day with a 7-day average", () => {
        const s = buildMetric(steps(60), "steps", range(59));

        expect(s.points).toHaveLength(60);
        expect(s.count).toBe(60);
        expect(s.points.every(p => p.value !== null)).toBe(true);
        // The first two days have too few readings for an average, then every day has one.
        expect(s.points.slice(0, 2).every(p => p.avg === null)).toBe(true);
        expect(s.points.slice(6).every(p => p.avg !== null)).toBe(true);
        expect(s.points.at(-1)!.avg).toBe(8560); // mean of 8530..8590
    });

    it("leaves a missing day as a gap, not a zero", () => {
        const data = steps(10);
        data.activity.splice(4, 1);
        const s = buildMetric(data, "steps", range(9));

        expect(s.points.find(p => p.date === data.activity[3].date)).toBeDefined();
        expect(s.points.filter(p => p.value === null)).toHaveLength(1);
    });

    it("draws a baseline band only once there are 14 readings before the day", () => {
        const s = buildMetric(steps(30, () => 9000), "steps", range(29));

        expect(s.points[13].band).toBeNull();
        expect(s.points[14].band).toEqual([9000, 9000]);
    });

    it("uses history before the period for the average and the baseline", () => {
        const s = buildMetric(steps(90), "steps", range(6));

        expect(s.points).toHaveLength(7);
        expect(s.count).toBe(7);
        expect(s.points[0].avg).not.toBeNull();
        expect(s.points[0].band).not.toBeNull();
    });

    it("reports the sources of the period, most used first", () => {
        const data = steps(5);
        data.activity[0] = { ...data.activity[0], source: "Oura" };
        const s = buildMetric(data, "steps", range(4));

        expect(s.sources).toEqual(["Garmin", "Oura"]);
    });

    it("sums the night and naps into hours asleep", () => {
        const date = dateBack(0);
        const session = { date, source: "Oura", startUtc: "", endUtc: "", utcOffsetMinutes: 60, awakeMin: null, lightMin: null, remMin: null, efficiencyPct: null, score: null };
        const data: GetHealthDataOutput = { ...empty, sleep: [{ ...session, asleepMin: 420, deepMin: 80 }, { ...session, asleepMin: 30, deepMin: null }] };

        expect(buildMetric(data, "sleep", range(0)).latest).toEqual({ date, value: 7.5 });
        expect(sleepDetails(data).get(date)).toMatchObject({ asleepMin: 450, deepMin: 80, remMin: null });
    });

    it("reads resting HR and HRV from the heart metrics", () => {
        const data: GetHealthDataOutput = { ...empty, heart: [{ date: dateBack(0), source: "Garmin", restingHr: 52, hrvRmssdMs: 61.4, spO2Pct: null, respiratoryRate: null, skinTempDeltaC: null }] };

        expect(buildMetric(data, "restingHr", range(0)).average).toBe(52);
        expect(buildMetric(data, "hrv", range(0)).average).toBe(61.4);
        expect(buildMetric(data, "steps", range(0)).count).toBe(0);
    });
});

describe("helpers", () => {
    it("fetches the look-back before the period, capped by the API limit", () => {
        expect(fetchWindow(range(28))).toEqual({ from: dateBack(88), to: dateBack(0) });
        expect(fetchWindow(range(5000)).from).toBe(dateBack(2000));
    });

    it("knows when there is nothing to show", () => {
        expect(hasHealthData(null)).toBe(false);
        expect(hasHealthData(empty)).toBe(false);
        expect(hasHealthData(steps(1))).toBe(true);
    });

    it("formats sources and durations for people", () => {
        expect(sourceLabel("GoogleHealth")).toBe("Google Health");
        expect(sourceLabel("Ingest")).toBe("Health API");
        expect(formatHours(7.42)).toBe("7 h 25 m");
        expect(formatHours(0.5)).toBe("30 m");
        expect(STEPS_GOAL).toBe(10_000);
    });
});
