import { describe, expect, it } from "vitest";
import type { Race } from "../cardio-fuel/api.ts";
import { cardioGrowthIssue } from "../programs/programMath.ts";
import { sessionPlans } from "../programs/sessionMatch.ts";
import type { ProgramData } from "../programs/types.ts";
import type { WorkoutTemplate } from "../templates/api.ts";
import { assignSessions, planVersions, type Recent } from "./racePlan.ts";
import { missedWeek, rebuiltWeeks, sessionsOf } from "./rebuild.ts";

const race = { id: "r", name: "Half", date: "2027-04-11", sport: "Running", distanceKm: 21.1, minutes: 110, effort: "AllOut" } as Race;
const now = (weekKm: number): Recent => ({ Run: { weekKm, longestKm: 9 }, Ride: { weekKm: 0, longestKm: 0 }, Swim: { weekKm: 0, longestKm: 0 } });
const template = (id: string, sets: number) => ({ id, name: id, userId: "u", exercises: [{ exerciseId: "run", order: 1,
    sets: Array.from({ length: sets }, (_, i) => ({ type: "Cardio", order: i + 1, distance: 5, distanceUnit: "km", duration: null })) }] }) as unknown as WorkoutTemplate;
const plans = sessionPlans([template("easy", 1), template("long", 1), template("intervals", 5)], [{ id: "run", discipline: "Run" }]);
const sessions = assignSessions(["Tuesday", "Thursday", "Friday", "Sunday"], race, now(20));
const version = planVersions({ race, today: "2027-01-18", recent: now(20), sessions })[0]!;
const program: ProgramData = {
    id: "p", name: "Half", startDate: version.start, repeats: false, raceId: "r", endDate: race.date, changes: [], weeks: version.weeks,
    days: sessions.map(s => ({ weekday: s.weekday, templateId: s.kind, longRun: s.kind === "long", fuelRehearsal: false, lighterLegs: false })),
};
const run = (on: string) => ({ id: on, loggedAt: `${on}T10:00:00`, exercises: [{ exerciseId: "run", sets: [{ type: "Cardio", distance: 12, distanceUnit: "km", duration: null }] }] });

describe("a missed week", () => {
    it("reads the plan back from its templates", () => expect(sessionsOf(program, plans)).toEqual(sessions));

    it("is offered only after a whole week without running", () => {
        expect(missedWeek(program, [], "2027-02-10", plans)).toBe("2027-02-01");
        expect(missedWeek(program, [run("2027-02-07")], "2027-02-10", plans)).toBeNull();
        // Its first week, and race week, have nothing to rebuild.
        expect(missedWeek(program, [], version.start, plans)).toBeNull();
        expect(missedWeek(program, [], "2027-04-07", plans)).toBeNull();
        expect(missedWeek({ ...program, raceId: null }, [], "2027-02-10", plans)).toBeNull();
    });

    it("rebuilds from now on, lower, and still within the 10%", () => {
        const weeks = rebuiltWeeks(program, race, now(12), "2027-02-10", plans), from = 3;
        expect(weeks).toHaveLength(program.weeks.length);
        expect(weeks.slice(0, from)).toEqual(program.weeks.slice(0, from));
        expect(weeks[from]!.cardioKm!).toBeLessThanOrEqual(12);
        expect(cardioGrowthIssue(weeks.slice(from))).toBeNull();
        expect(weeks.at(-1)!.deload).toBe(true);
    });
});
