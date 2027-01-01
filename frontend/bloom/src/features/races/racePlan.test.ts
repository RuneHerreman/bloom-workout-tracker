import { describe, expect, it } from "vitest";
import { cardioGrowthIssue } from "../programs/programMath.ts";
import type { Race } from "../cardio-fuel/api.ts";
import { assignSessions, planSummary, planVersions, weeksBetween, type Recent } from "./racePlan.ts";

const race = (patch: Partial<Race> = {}): Race => ({
    id: "r", name: "Half", date: "2027-04-11", startTime: "09:00:00", sport: "Running", distanceKm: 21.1, minutes: 110, swimMinutes: null, bikeMinutes: null,
    transition1Minutes: null, transition2Minutes: null, swimKm: null, bikeKm: null, runKm: null, effort: "AllOut", course: null, result: null, ...patch,
});
const recent = (run = 20, longest = 9): Recent => ({ Run: { weekKm: run, longestKm: longest }, Ride: { weekKm: 50, longestKm: 30 }, Swim: { weekKm: 2, longestKm: 1 } });
const days = ["Tuesday", "Thursday", "Friday", "Sunday"];
const build = (r: Race, now: Recent, today: string, on = days) => {
    const sessions = assignSessions(on, r, now);
    return { sessions, versions: planVersions({ race: r, today, recent: now, sessions }) };
};
const total = (w: { distances?: { km: number }[] | null }) => (w.distances ?? []).reduce((n, d) => n + d.km, 0);

describe("a plan from your own data", () => {
    it("puts the long run at the weekend and intervals away from it", () => {
        expect(build(race(), recent(), "2027-01-04").sessions).toEqual([
            { weekday: "Tuesday", sport: "Run", kind: "easy" }, { weekday: "Thursday", sport: "Run", kind: "intervals" },
            { weekday: "Friday", sport: "Run", kind: "easy" }, { weekday: "Sunday", sport: "Run", kind: "long" },
        ]);
        expect(assignSessions(days, race(), recent(8)).some(s => s.kind === "intervals")).toBe(false);
    });

    it.each([[5, 3], [12, 6], [20, 9], [37, 15], [70, 25]])("from %i km a week it starts there, never grows over 10%% and ends on race week", (weekKm, longest) => {
        const now = recent(weekKm, longest);
        const { sessions, versions: [plan] } = build(race(), now, "2027-01-04");
        expect(plan!.kind).toBe("full");
        expect(weeksBetween(plan!.start, race().date)).toBe(plan!.weeks.length);
        expect(cardioGrowthIssue(plan!.weeks)).toBeNull();
        const { first, peak } = planSummary(plan!.weeks, sessions, "Run");
        expect(first).toBeLessThanOrEqual(Math.max(weekKm, 9));
        expect(first).toBeGreaterThan(Math.max(weekKm, 9) * 0.9);
        expect(peak).toBeGreaterThan(Math.max(first, 0) * (weekKm > 50 ? 0.99 : 1.3));
        // The last two weeks come down from the biggest.
        const totals = plan!.weeks.map(total);
        expect(totals[totals.length - 2]!).toBeLessThan(peak * 0.75);
        expect(totals[totals.length - 1]!).toBeLessThan(peak * 0.5);
    });

    it("never makes the long run more than 10% longer than the longest of the last 30 days", () => {
        const { versions: [plan] } = build(race(), recent(40, 9), "2027-01-04");
        const long = plan!.weeks.map(w => w.distances!.find(d => d.weekday === "Sunday")?.km ?? 0);
        long.forEach((km, i) => expect(km).toBeLessThanOrEqual(Math.max(i < 4 ? 9 : 0, ...long.slice(Math.max(0, i - 4), i)) * 1.1 + 0.5));
        expect(Math.max(...long)).toBeLessThanOrEqual(19);
    });

    it("leaves no run too short to lace up for", () => {
        for (const weekKm of [18, 30, 50]) for (const today of ["2027-01-04", "2027-02-08", "2027-03-15"])
            for (const v of build(race(), recent(weekKm), today).versions) for (const w of v.weeks) for (const d of w.distances!) expect(d.km).toBeGreaterThanOrEqual(1.5);
    });

    it("never puts a whole week in the one ride there is", () => {
        const tri = race({ sport: "Triathlon", distanceKm: null, swimKm: 1.5, bikeKm: 40, runKm: 10 }), now = recent(20);
        const sessions = [{ weekday: "Monday", sport: "Swim", kind: "long" }, { weekday: "Thursday", sport: "Ride", kind: "long" }, { weekday: "Sunday", sport: "Run", kind: "long" }] as const;
        for (const v of planVersions({ race: tri, today: "2027-01-04", recent: now, sessions: [...sessions] })) for (const w of v.weeks)
            expect(w.distances!.find(d => d.weekday === "Thursday")?.km ?? 0).toBeLessThanOrEqual(60);
    });

    it("plans nothing on race day, and nothing after it", () => {
        const saturday = race({ date: "2027-04-10" });
        const { versions: [plan] } = build(saturday, recent(), "2027-01-04");
        expect(plan!.weeks.at(-1)!.distances!.map(d => d.weekday).sort()).toEqual(["Friday", "Thursday", "Tuesday"]);
    });

    it("offers two ways when there's less time than it takes, and only a taper under six weeks", () => {
        const { versions } = build(race(), recent(), "2027-02-08");
        expect(versions.map(v => v.kind)).toEqual(["squeezed", "partway"]);
        expect(versions[0]!.weeks).toHaveLength(9);
        expect(versions[1]!.weeks).toHaveLength(9);
        const peak = (v: typeof versions[number]) => Math.max(...v.weeks.map(total));
        expect(peak(versions[1]!)).toBeGreaterThan(peak(versions[0]!));

        const short = build(race(), recent(), "2027-03-15").versions;
        expect(short.map(v => v.kind)).toEqual(["taper"]);
        expect(Math.max(...short[0]!.weeks.map(total))).toBeLessThanOrEqual(20);
    });

    it("still plans with the race this week", () => {
        const [plan] = build(race(), recent(), "2027-04-07").versions;
        expect(plan).toMatchObject({ kind: "taper", start: "2027-04-07" });
        expect(plan!.weeks).toHaveLength(1);
    });

    it("keeps the week of another race you go all out in light", () => {
        const sessions = assignSessions(days, race(), recent());
        const plan = (effort: Race["effort"]) => planVersions({ race: race(), today: "2027-01-04", recent: recent(), sessions, others: [{ id: "x", date: "2027-02-14", effort }] })[0]!;
        const at = weeksBetween(plan("AllOut").start, "2027-02-14") - 1;
        expect(plan("AllOut").weeks[at]!.deload).toBe(true);
        expect(plan("ForFun").weeks[at]!.deload).toBe(at % 4 === 3);
    });
});

describe("a triathlon plan", () => {
    const olympic = race({ sport: "Triathlon", distanceKm: null, minutes: 170, swimKm: 1.5, bikeKm: 40, runKm: 10 });
    it("gives every sport its days and its own growth", () => {
        const on = ["Monday", "Tuesday", "Wednesday", "Thursday", "Saturday", "Sunday"];
        const { sessions, versions: [plan] } = build(olympic, recent(), "2027-01-04", on);
        expect(new Set(sessions.map(s => s.weekday)).size).toBe(6);
        expect(sessions.filter(s => s.sport === "Swim")).toHaveLength(2);
        expect(sessions.find(s => s.weekday === "Sunday")).toMatchObject({ sport: "Run", kind: "long" });
        expect(sessions.find(s => s.weekday === "Saturday")).toMatchObject({ sport: "Ride", kind: "long" });
        expect(plan!.weeks.every(w => w.cardioKm === null)).toBe(true);
        expect(planSummary(plan!.weeks, sessions, "Ride").first).toBeCloseTo(50, -1);
        for (const sport of ["Run", "Ride", "Swim"] as const) expect(planSummary(plan!.weeks, sessions, sport).peak).toBeGreaterThan(planSummary(plan!.weeks, sessions, sport).first);
    });
    it("fits three days: one of each", () => {
        expect(assignSessions(["Monday", "Wednesday", "Saturday"], olympic, recent()).map(s => s.sport).sort()).toEqual(["Ride", "Run", "Swim"]);
    });
});
