import { describe, expect, it } from "vitest";
import { addDays, formatWeekRange, isoWeekId, startOfWeek, toIsoDate, weekFromParam, weekName } from "./weeks.ts";

const NOW = new Date(2026, 2, 12, 10, 0); // Thursday 12 March 2026, in week 11

describe("weekFromParam", () => {
    it("is the current week without a parameter", () => {
        expect(toIsoDate(weekFromParam(undefined, NOW))).toBe("2026-03-09");
    });

    it("reads an ISO week", () => {
        expect(toIsoDate(weekFromParam("2026-W05", NOW))).toBe("2026-01-26");
        expect(toIsoDate(weekFromParam("2025-W01", NOW))).toBe("2024-12-30");
        expect(toIsoDate(weekFromParam("2020-W53", NOW))).toBe("2020-12-28");
    });

    it("reads a date as the week it falls in", () => {
        expect(toIsoDate(weekFromParam("2026-02-15", NOW))).toBe("2026-02-09"); // a Sunday
        expect(toIsoDate(weekFromParam("2026-02-09", NOW))).toBe("2026-02-09"); // a Monday
    });

    it("falls back to this week for nonsense, impossible weeks and the future", () => {
        for (const bad of ["abc", "2026-W00", "2026-W54", "2025-W53", "2026-02-30", "2026-W99"]) {
            expect(toIsoDate(weekFromParam(bad, NOW)), bad).toBe("2026-03-09");
        }
        expect(toIsoDate(weekFromParam("2026-W30", NOW))).toBe("2026-03-09");
        expect(toIsoDate(weekFromParam("2027-01-01", NOW))).toBe("2026-03-09");
    });
});

describe("isoWeekId", () => {
    it("numbers weeks the ISO way, across year boundaries", () => {
        expect(isoWeekId(new Date(2026, 2, 9))).toBe("2026-W11");
        expect(isoWeekId(new Date(2024, 11, 30))).toBe("2025-W01");
        expect(isoWeekId(new Date(2021, 0, 4))).toBe("2021-W01");
        expect(isoWeekId(new Date(2020, 11, 28))).toBe("2020-W53");
    });

    it("round-trips through the parameter for every week of a few years", () => {
        const now = new Date(2030, 0, 1);
        for (let monday = startOfWeek(new Date(2019, 5, 1)); monday < new Date(2026, 5, 1); monday = addDays(monday, 7)) {
            expect(toIsoDate(weekFromParam(isoWeekId(monday), now)), isoWeekId(monday)).toBe(toIsoDate(monday));
        }
    });
});

describe("labels", () => {
    it("writes a week's range compactly", () => {
        expect(formatWeekRange(new Date(2026, 2, 9))).toBe("9–15 Mar 2026");
        expect(formatWeekRange(new Date(2026, 2, 30))).toBe("30 Mar – 5 Apr 2026");
        expect(formatWeekRange(new Date(2025, 11, 29))).toBe("29 Dec 2025 – 4 Jan 2026");
    });

    it("names this week, last week and older ones", () => {
        expect(weekName(new Date(2026, 2, 9), NOW)).toBe("This week");
        expect(weekName(new Date(2026, 2, 2), NOW)).toBe("Last week");
        expect(weekName(new Date(2026, 1, 16), NOW)).toBe("Week 8");
    });
});
