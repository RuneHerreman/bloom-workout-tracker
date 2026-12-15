import { describe, expect, it } from "vitest";
import type { YearInReview } from "./api.ts";
import { biggestGains, buildShareCard } from "./shareCard.ts";
import { isRecapSeason, recapYear } from "./api.ts";
import { buildHeatmap } from "./heatmap.ts";

const metrics = (weightKg: number | null) => ({
    sessions: 120, activeDays: 100, sets: 1800, volumeKg: 456_000,
    setsByMuscleGroup: [],
    cardio: { sessions: 30, distanceKm: 312.4, durationMinutes: 1800 },
    health: { avgSleepMinutes: 450, avgRestingHr: 52, avgSteps: 9000, weightKg, weightChangeKg: weightKg === null ? null : -2.5 },
});

const year = (): YearInReview => ({
    year: 2026,
    current: metrics(79.5),
    previous: metrics(82),
    trainingMinutes: 3000,
    topExercises: [
        { exerciseId: "1", name: "Bench press", sessions: 90, sets: 300 },
        { exerciseId: "2", name: "Squat", sessions: 80, sets: 280 },
        { exerciseId: "3", name: "Deadlift", sessions: 60, sets: 200 },
        { exerciseId: "4", name: "Row", sessions: 50, sets: 150 },
    ],
    prs: [{ exerciseId: "1", exerciseName: "Bench press", weightKg: 100, previousBestKg: 95, date: "2026-03-10" }],
    longestStreak: { days: 9, from: "2026-04-10", to: "2026-04-18" },
    bestMonth: { month: 3, sessions: 14, volumeKg: 40_000 },
    sessionsByMonth: [8, 9, 14, 10, 10, 9, 8, 9, 11, 10, 10, 12],
    activeDays: [{ date: "2026-03-10", sessions: 2 }],
    goal: null,
    goalWeeks: null,
});

describe("share card", () => {
    it("holds your totals, calendar, biggest gain and most trained exercise", () => {
        const card = buildShareCard(year(), { showCardio: true });
        expect(card.title).toBe("2026 in review");
        expect(card.subtitle).toBe("120 workouts on 100 days");
        expect(Object.fromEntries(card.stats.map(s => [s.label, s.value]))).toMatchObject({
            Lifted: "456 t", "Time trained": "about 50 h", "Longest streak": "9 days", Records: "1", "Best month": "March",
        });
        expect(card.highlights).toEqual([{ label: "Biggest gain, +5 kg", value: "Bench press" }, { label: "Most trained", value: "Bench press" }]);
        expect(card.weeks.flat().filter(l => l > 0)).toEqual([2]);
    });

    // Acceptance: the exported image contains no map and no home locations.
    it("carries no map, route, coordinates or location, only plain strings", () => {
        const card = buildShareCard(year(), { showCardio: true });
        const everything = JSON.stringify(card);

        expect(Object.keys(card).sort()).toEqual(["highlights", "stats", "subtitle", "title", "weeks", "year"]);
        for (const part of [...[...card.stats, ...card.highlights].flatMap(s => [s.label, s.value]), card.title, card.subtitle])
            expect(typeof part).toBe("string");
        expect(everything).not.toMatch(/map|route|gpx|lat(itude)?\b|lng|lon(gitude)?\b|location|address|home/i);
        expect(everything).not.toMatch(/-?\d{1,3}\.\d{4,}\s*,\s*-?\d{1,3}\.\d{4,}/);
    });

    // Sensitive numbers: body numbers never go on a picture you share, whatever the setting.
    it("never carries body numbers", () => {
        const data = year();
        const everything = JSON.stringify(buildShareCard(data, { showCardio: true }));
        expect(everything).not.toMatch(/weight|body fat|calor|79\.5|82 kg/i);

        data.current.health.weightKg = null;
        expect(JSON.stringify(buildShareCard(data, { showCardio: true }))).toBe(everything);
    });

    it("leaves the distance out when the cardio module is off", () => {
        const labels = (showCardio: boolean) => buildShareCard(year(), { showCardio }).stats.map(s => s.label);
        expect(labels(true)).toContain("Distance");
        expect(labels(false)).not.toContain("Distance");
    });

    it("skips what the year doesn't have", () => {
        const data = year();
        data.trainingMinutes = 0;
        data.prs = [];
        data.longestStreak = { days: 0, from: null, to: null };
        data.bestMonth = null;
        data.topExercises = [];
        const card = buildShareCard(data, { showCardio: false });
        expect(card.stats.map(s => s.label)).toEqual(["Lifted"]);
        expect(card.highlights).toEqual([]);
    });

    it("puts the biggest jump first and never a typo or a first weight", () => {
        const pr = (exerciseName: string, weightKg: number, previousBestKg: number) => ({ exerciseId: exerciseName, exerciseName, weightKg, previousBestKg, date: "2026-03-10" });
        expect(biggestGains([pr("Row", 80, 75), pr("Squat", 150, 130), pr("Typo", 9999, 100), pr("Leg raise", 64, 0)]).map(p => p.exerciseName)).toEqual(["Squat", "Row"]);
    });
});

describe("recap season", () => {
    it("runs from mid-December to mid-January and looks at the year that ends", () => {
        expect([new Date(2026, 11, 14), new Date(2026, 11, 15), new Date(2027, 0, 15), new Date(2027, 0, 16)].map(isRecapSeason)).toEqual([false, true, true, false]);
        expect([recapYear(new Date(2026, 11, 20)), recapYear(new Date(2027, 0, 5)), recapYear(new Date(2027, 1, 1))]).toEqual([2026, 2026, 2027]);
    });
});

describe("heatmap", () => {
    it("has a column per week, Monday first, padded around the year", () => {
        const map = buildHeatmap(2026, [{ date: "2026-01-05", sessions: 1 }, { date: "2026-03-10", sessions: 5 }]);
        // 1 January 2026 is a Thursday: Monday to Wednesday of the first column are padding.
        expect(map.weeks[0].map(c => c.level)).toEqual([-1, -1, -1, 0, 0, 0, 0]);
        expect(map.weeks[1][0]).toMatchObject({ date: "2026-01-05", level: 1 });
        expect(map.weeks.flat().find(c => c.date === "2026-03-10")).toMatchObject({ sessions: 5, level: 3 });
        expect(map.weeks.flat().filter(c => c.date !== null)).toHaveLength(365);
        expect(map.weeks).toHaveLength(53);
        expect(map.months).toHaveLength(12);
        expect(map.months[0]).toEqual({ month: 1, week: 0 });
    });

    it("handles a leap year that starts on a Monday", () => {
        const map = buildHeatmap(2024, []);
        expect(map.weeks[0][0].date).toBe("2024-01-01");
        expect(map.weeks.flat().filter(c => c.date !== null)).toHaveLength(366);
    });
});
