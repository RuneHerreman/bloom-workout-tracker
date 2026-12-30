import { describe, expect, it } from "vitest";
import type { ActiveMinutesDayData, LoggedMinutesData } from "../health/api.ts";
import { activeMinutesModel } from "./activeMinutesModel.ts";
import type { Bucket } from "./range.ts";
import { shiftDate } from "../food/timeline.ts";

// 2026-12-14 is a Monday, 2026-12-27 a Sunday.
const day = (date: string, moderate: number, vigorous: number | null = 0, light: number | null = 100): ActiveMinutesDayData => ({
    date, source: "GoogleHealth", active: moderate + (vigorous ?? 0), vigorous, light, guideline: moderate + 2 * (vigorous ?? 0),
});
const week = (monday: string, moderate: number, vigorous: number | null = 0) => Array.from({ length: 7 }, (_, i) => day(shiftDate(monday, i), moderate, vigorous));
const model = (days: ActiveMinutesDayData[], bucket: Bucket = "Week", o: { from?: string | null; today?: string; logged?: LoggedMinutesData[] } = {}) =>
    activeMinutesModel({ days, logged: o.logged ?? [] }, { from: o.from === undefined ? "2026-12-14" : o.from, today: o.today ?? "2026-12-27", bucket, rangeNote: "note" });
const stat = (m: ReturnType<typeof model>, label: string) => m.factGroups?.flatMap(g => g.stats).find(s => s.label === label)?.value;

describe("active minutes", () => {
    it("holds a week's total against the WHO range, a vigorous minute counted twice", () => {
        const m = model([...week("2026-12-14", 20, 5), ...week("2026-12-21", 10)]);
        expect(m.refBand).toMatchObject({ from: 150, to: 300 });
        expect(m.points.map(p => p.values)).toEqual([{ moderate: 140, vigorous: 70 }, { moderate: 70, vigorous: 0 }]);
        expect(m.pointHeadline?.(0)).toEqual({ value: "210", unit: "min" });
        expect(stat(m, "Weeks of 150 min or more")).toBe("1/2");
    });

    it("shows light minutes apart and never counts them", () => {
        const m = model(week("2026-12-21", 10), "Week", { from: "2026-12-21" });
        expect(m.summary?.value).toBe("70");
        expect(stat(m, "Light, not counted")).toBe("11h 40m");
    });

    it("makes a month an average week, so the range still fits", () => {
        const m = model([day("2026-12-01", 30), day("2026-12-02", 10)], "Month", { from: "2026-12-01" });
        expect(m.points[0].values.moderate).toBe(140);
        expect(m.refBand).not.toBeNull();
    });

    it("has no weekly range on single days", () => {
        const m = model([day("2026-12-22", 30)], "Day", { from: "2026-12-21" });
        expect(m.refBand).toBeNull();
        expect(m.legend.some(l => l.label.startsWith("WHO"))).toBe(false);
    });

    it("starts on a whole week, and doesn't judge the one still running", () => {
        const m = model([...week("2026-12-14", 25), day("2026-12-21", 5), day("2026-12-22", 5)], "Week", { from: "2026-12-17", today: "2026-12-22" });
        expect(m.starts).toEqual(["2026-12-14", "2026-12-21"]);
        expect(m.points[0].values.moderate).toBe(175);
        expect(stat(m, "Weeks of 150 min or more")).toBeUndefined();
    });

    it("leaves a day without a reading empty, not zero", () => {
        const m = model([day("2026-12-21", 30), day("2026-12-23", 0)], "Day", { from: "2026-12-21", today: "2026-12-23" });
        expect(m.points.map(p => p.values.moderate)).toEqual([30, null, 0]);
        expect(m.summary?.value).toBe("15");
    });

    it("counts everything once for a source that doesn't split", () => {
        const m = model(week("2026-12-21", 30, null), "Week", { from: "2026-12-21" });
        expect(m.series.map(s => s.key)).toEqual(["moderate"]);
        expect(m.summary?.value).toBe("210");
    });

    it("says how much of a week was logged as training and as everyday", () => {
        const m = model(week("2026-12-21", 30), "Week", { from: "2026-12-21", logged: [
            { date: "2026-12-21", training: 45, everyday: 20 }, { date: "2026-12-24", training: 30, everyday: 0 }, { date: "2026-12-10", training: 99, everyday: 99 },
        ] });
        expect(m.rows[0].sub).toBe("Logged: 1h 15m training · 20 min everyday");
        expect(stat(m, "Training")).toBe("1h 15m");
    });

    it("says what fills it when there is nothing", () => {
        const m = model([]);
        expect(m.empty).toContain("Google Health");
        expect(m.summary?.value).toBe("–");
        expect(m.factGroups).toEqual([]);
        expect(m.rows).toEqual([]);
    });
});
