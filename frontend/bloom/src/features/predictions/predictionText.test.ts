import { describe, expect, it } from "vitest";
import { shiftDate } from "../food/timeline.ts";
import type { LiftPredictionData, RacePredictionData } from "./api.ts";
import { kgRange, liftNote, projectionPoints, raceDetail, raceNote } from "./predictionText.ts";

const race = (r: Partial<RacePredictionData> = {}): RacePredictionData =>
    ({ key: "10k", label: "10 km", seconds: 3127, fastSeconds: 2971, slowSeconds: 3283, neededLabel: null, fromLabel: "5 km", fromSeconds: 1500, fromDate: "2026-12-01", ...r });

const lift: LiftPredictionData = {
    days: Array.from({ length: 85 }, (_, i) => ({ date: shiftDate("2026-12-10", i), kg: 100 + i, lowKg: 98 + i, highKg: 102.5 + i })),
    sessions: 20, typicalErrorKg: 2.14, typicalErrorPct: 1.9, checks: 12,
};

describe("race predictions", () => {
    it("gives the range and where it comes from", () => expect(raceDetail(race())).toBe("49:31–54:43 · from your 5 km in 25:00"));
    it("refuses what's too far", () =>
        expect(raceDetail(race({ key: "marathon", seconds: null, fastSeconds: null, slowSeconds: null, neededLabel: "Half marathon" }))).toBe("Too far to say. Run a half marathon first."));
    it("labels the population default, and the personal exponent", () => {
        expect(raceNote({ exponent: 1.06, personal: false, typicalErrorPct: null, checks: 0, races: [] })).toMatch(/population default \(exponent 1\.06\).*too few records/);
        expect(raceNote({ exponent: 1.093, personal: true, typicalErrorPct: 2.3, checks: 7, races: [] })).toBe(
            "Riegel's formula, fitted to your own times (exponent 1.09). For 7 of your own records it was typically 2.3% off.");
    });
});

describe("a lift's projection", () => {
    it("says how far off it typically is", () => {
        expect(liftNote(lift)).toContain("typically 2.1 kg (1.9%) off");
        expect(liftNote({ ...lift, typicalErrorKg: null, typicalErrorPct: null, checks: 0 })).toContain("too little history");
        expect(kgRange(lift.days[0])).toBe("98–102.5 kg");
    });

    it("starts in the bucket of today and goes on from there", () => {
        // 10 December 2026 is a Thursday.
        const weeks = projectionPoints(lift, "2026-12-10", "Week", "3M");
        expect(weeks.slice(0, 2).map(w => [w.start, w.day.kg])).toEqual([["2026-12-07", 100], ["2026-12-14", 104]]);
        expect(weeks).toHaveLength(13);
        expect(projectionPoints(lift, "2026-12-10", "Month", "All").map(m => m.start)).toEqual(["2026-12-01", "2027-01-01", "2027-02-01", "2027-03-01"]);
        expect(projectionPoints(lift, "2026-12-10", "Day", "1W")).toHaveLength(8);
    });
});
