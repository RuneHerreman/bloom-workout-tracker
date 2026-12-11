import { describe, expect, it } from "vitest";
import type { GoalData, GoalProgressData } from "./api.ts";
import { formatTime, goalTitle, neededPerWeek, nowText, outlookText, parseNumber, parseTime, privateTitle, rateText, shortOutlook, sortGoals } from "./goalText.ts";

const now = new Date(2026, 11, 10);

const progress = (p: Partial<GoalProgressData> = {}): GoalProgressData =>
    ({ current: null, done: 0, reachedOn: null, ratePerWeek: null, projectedOn: null, periodsDone: null, points: [], ...p });

const goal = (g: Partial<GoalData> = {}): GoalData => ({
    id: "g", kind: "BodyWeight", target: 75, exerciseId: null, reps: null, distanceKm: null, periods: null, startDate: "2026-12-01",
    startValue: 80, deadline: null, status: "Active", achievedOn: null, lowerIsBetter: true, announce: false, progress: progress({ current: 78 }), ...g,
});

describe("goal titles", () => {
    it.each([
        [goal(), "Body weight 75 kg"],
        [goal({ kind: "BodyFat", target: 14.5 }), "Body fat 14.5%"],
        [goal({ kind: "Lift", target: 140, reps: 1 }), "Squat 140 kg"],
        [goal({ kind: "Lift", target: 140, reps: 5 }), "Squat 140 kg × 5"],
        [goal({ kind: "Lift", target: 140 }), "Squat 140 kg (estimated 1RM)"],
        [goal({ kind: "CardioTime", target: 3000, distanceKm: 10 }), "Squat 10 km in 50:00"],
        [goal({ kind: "Frequency", target: 3, periods: 4 }), "3 sessions a week for 4 weeks"],
        [goal({ kind: "Distance", target: 100, periods: 1 }), "Cardio 100 km a month"],
        [goal({ kind: "Distance", target: 100, exerciseId: "x", periods: 2 }), "Squat 100 km a month for 2 months"],
    ])("%#: says what it's about", (g, title) => expect(goalTitle(g, "Squat")).toBe(title));

    it("leaves the numbers out when they're sensitive", () => {
        expect(privateTitle(goal())).toBe("Body weight goal");
        expect(privateTitle(goal({ kind: "Frequency", target: 3 }))).toBe("3 sessions a week");
    });
});

describe("times and numbers", () => {
    it("reads times", () => {
        expect([parseTime("50:00"), parseTime("1:02:05"), parseTime("50")]).toEqual([3000, 3725, 3000]);
        expect([parseTime(""), parseTime("a"), parseTime("50:75"), parseTime("0:00"), parseTime("1:2:3:4")]).toEqual([null, null, null, null, null]);
        expect([formatTime(3000), formatTime(3725), formatTime(62)]).toEqual(["50:00", "1:02:05", "1:02"]);
    });
    it("reads numbers with a comma or a point", () =>
        expect([parseNumber("72,5"), parseNumber("72.5"), parseNumber("0"), parseNumber("-1"), parseNumber("x")]).toEqual([72.5, 72.5, null, null, null]));
});

describe("where it stands", () => {
    it("says where they are", () => {
        expect(nowText(goal())).toBe("78 kg now · started at 80 kg");
        expect(nowText(goal({ progress: progress() }))).toBe("Nothing logged yet");
        expect(nowText(goal({ kind: "Frequency", target: 3, periods: 4, progress: progress({ current: 1, periodsDone: 2 }) }))).toBe("1 session this week · 2 of 4 weeks");
    });

    it("gives the projected date against the deadline", () => {
        const at = (projectedOn: string | null, deadline: string | null, ratePerWeek: number | null = -0.5) =>
            outlookText(goal({ deadline, progress: progress({ current: 78, projectedOn, ratePerWeek }) }), now);
        expect(at("2027-01-20", "2027-06-30")).toBe("On track: around 20 Jan 2027, deadline 30 Jun 2027.");
        expect(at("2027-07-20", "2027-06-30")).toBe("At this pace around 20 Jul 2027, after your deadline of 30 Jun 2027.");
        expect(at("2026-12-20", null)).toBe("At this pace: around 20 Dec.");
        expect(at(null, "2027-06-30")).toBe("Not moving toward it at this pace.");
        expect(at(null, null, null)).toBe("A projected date shows after a few weeks of data.");
    });

    it("gives a lift a range of dates", () => {
        const at = (eta: GoalProgressData["eta"], deadline: string | null = null) =>
            goal({ kind: "Lift", target: 140, deadline, lowerIsBetter: false, progress: progress({ current: 130, ratePerWeek: 0.5, eta }) });
        const range = { outlook: "OnTrend", from: "2027-01-05", to: "2027-02-20" } as const;
        expect(outlookText(at(range), now)).toBe("Likely between 5 Jan 2027 and 20 Feb 2027.");
        expect(outlookText(at(range, "2027-03-01"), now)).toBe("On track: likely between 5 Jan 2027 and 20 Feb 2027; deadline 1 Mar 2027.");
        expect(outlookText(at(range, "2027-02-01"), now)).toBe("Likely between 5 Jan 2027 and 20 Feb 2027; deadline 1 Feb 2027.");
        expect(outlookText(at(range, "2026-12-31"), now)).toBe("Likely between 5 Jan 2027 and 20 Feb 2027, after your deadline of 31 Dec.");
        expect(outlookText(at({ ...range, to: null }), now)).toBe("Likely from 5 Jan 2027, but it may take more than 12 weeks.");
        expect(outlookText(at({ outlook: "Later", from: null, to: null }), now)).toBe("More than 12 weeks away on your current trend.");
        expect(outlookText(at({ outlook: "NotOnTrend", from: null, to: null }), now)).toBe("Not on your current trend.");
        expect(outlookText(at(null), now)).toBe("A likely date shows after about 8 weeks of this lift.");
        expect([shortOutlook(at(range), now), shortOutlook(at({ ...range, to: null }), now)]).toEqual(["5 Jan 2027 – 20 Feb 2027", "From 5 Jan 2027"]);
    });

    it("says nothing about when with predictions off", () => {
        expect(outlookText(goal({ kind: "Lift" }), now, false)).toBe("");
        expect(outlookText(goal({ deadline: "2026-12-31" }), now, false)).toBe("Deadline 31 Dec.");
    });

    it("says it's reached or missed", () => {
        expect(outlookText(goal({ status: "Achieved", achievedOn: "2026-12-05" }), now)).toBe("Reached on 5 Dec");
        expect(outlookText(goal({ status: "Missed", deadline: "2026-12-09" }), now)).toBe("The deadline was 9 Dec.");
        expect(shortOutlook(goal({ status: "Missed", deadline: "2026-12-09" }), now)).toBe("Deadline passed");
        expect(shortOutlook(goal({ deadline: "2026-12-20" }), now)).toBe("By 20 Dec");
    });

    it("gives the pace it has and the pace it needs", () => {
        expect(rateText("BodyWeight", -0.7)).toBe("−0.7 kg a week");
        expect(rateText("CardioTime", -15)).toBe("−0:15 a week");
        expect(neededPerWeek(goal({ deadline: "2026-12-31" }), now)).toBeCloseTo(-1);
        expect(neededPerWeek(goal({ deadline: "2026-12-31", progress: progress({ current: 74 }) }), now)).toBeNull();
        expect(neededPerWeek(goal(), now)).toBeNull();
    });

    it("puts missed first, then the nearest deadline", () => {
        const list = [goal({ id: "done", status: "Achieved" }), goal({ id: "none" }), goal({ id: "soon", deadline: "2026-12-20" }), goal({ id: "missed", status: "Missed", deadline: "2026-12-01" })];
        expect(sortGoals(list).map(g => g.id)).toEqual(["missed", "soon", "none", "done"]);
    });
});
