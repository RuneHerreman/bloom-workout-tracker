import { describe, expect, it } from "vitest";
import { calculateDashboardStats } from "../dashboard/transforms.ts";
import type { ProgramData } from "../programs/types.ts";
import type { LoggedWorkout } from "../logbook/api.ts";
import { sessionPlans } from "../programs/sessionMatch.ts";
import { openWorkouts, sickBetween, sickDaysBetween, sickNow } from "./sickDays.ts";

const was = (start: string, end: string | null) => ({ id: start, start, end });

describe("sick days", () => {
    it("include the first and the last day; one still going has no end", () => {
        const periods = [was("2026-12-20", null), was("2026-12-03", "2026-12-05")];
        expect(sickBetween(periods, "2026-12-05", "2026-12-10")).toBe(true);
        expect(sickBetween(periods, "2026-12-06", "2026-12-19")).toBe(false);
        expect(sickBetween(periods, "2027-03-01", "2027-03-01")).toBe(true);
        expect(sickDaysBetween(periods, "2026-12-01", "2026-12-21")).toBe(5);
        expect(sickNow(periods)?.start).toBe("2026-12-20");
        expect(sickNow(periods.slice(1))).toBeNull();
    });
});

describe("the workouts to skip", () => {
    const week = { rir: null, repsDelta: 0, setDelta: 0, deload: false, cardioKm: null };
    const program: ProgramData = {
        id: "p", name: "Push pull", repeats: false, startDate: "2026-11-30", raceId: null, endDate: null,
        changes: [{ date: "2026-12-10", to: null }],
        days: ["Monday", "Thursday"].map(weekday => ({ weekday, templateId: "t", longRun: false, fuelRehearsal: false, lighterLegs: false })), weeks: [week, week, week, week],
    };

    it("run from the first sick day to the end of this week, without the ones done or skipped", () => {
        const done = [{ templateId: "t", loggedAt: "2026-12-14T12:00:00" }];
        // Sick from Monday the 7th; the 10th was skipped already, the 14th was done after all.
        expect(openWorkouts(program, done, "2026-12-07", "2026-12-15", sessionPlans([], []))).toEqual(["2026-12-07", "2026-12-17"]);
        expect(openWorkouts(program, [], "2026-12-15", "2026-12-15", sessionPlans([], []))).toEqual(["2026-12-17"]);
    });
});

describe("the week streak", () => {
    const NOW = new Date(2026, 11, 16, 12); // A Wednesday.
    const trained = (...days: string[]) => days.map(d => ({ id: d, name: d, loggedAt: `${d}T12:00:00`, exercises: [] }) as unknown as LoggedWorkout);
    // Two weeks of two days, a week of one, and this week's two.
    const logs = trained("2026-11-23", "2026-11-24", "2026-11-30", "2026-12-01", "2026-12-07", "2026-12-14", "2026-12-15");

    it("is kept, not added to, by a week missed while sick", () => {
        expect(calculateDashboardStats(logs, 2, NOW)).toMatchObject({ weekStreak: 1, bestWeekStreak: 2 });
        expect(calculateDashboardStats(logs, 2, NOW, [was("2026-12-09", "2026-12-10")])).toMatchObject({ weekStreak: 3, bestWeekStreak: 3 });
    });

    it("counts a week that made it, sick or not", () => {
        expect(calculateDashboardStats(logs, 2, NOW, [was("2026-12-02", "2026-12-08")]).weekStreak).toBe(3);
        expect(calculateDashboardStats(logs, 2, NOW, [was("2026-12-02", "2026-12-03")]).weekStreak).toBe(1);
    });
});
