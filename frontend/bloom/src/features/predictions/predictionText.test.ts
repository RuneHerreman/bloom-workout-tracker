import { describe, expect, it } from "vitest";
import { shiftDate } from "../food/timeline.ts";
import type { LiftPredictionData, RacePredictionData } from "./api.ts";
import { csComparison, csDetail, csGap, csNote, kgRange, liftNote, projectionPoints, raceDetail, raceNote } from "./predictionText.ts";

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

describe("critical speed", () => {
    const fit = { paceSecondsPerKm: 235, dPrimeM: 149, fastSecondsPerKm: 230, slowSecondsPerKm: 240, stdErrPct: 1.2, provisional: false, comparisons: [] };

    it("says the pace, with its range and what it is from", () => expect(csDetail(fit, 3)).toBe("3:50–4:00 /km · from your best 3 efforts of 2 to 15 minutes"));
    it("has no range with two efforts, and says why it's provisional", () => {
        const two = { ...fit, fastSecondsPerKm: null, slowSecondsPerKm: null, stdErrPct: null, provisional: true };
        expect(csDetail(two, 2)).toBe("from your best 2 efforts of 2 to 15 minutes");
        expect(csNote(two)).toMatch(/^Provisional: two efforts/);
    });
    it("calls a fit above 2% provisional and a lower one steady", () => {
        expect(csNote({ ...fit, stdErrPct: 3.4, provisional: true })).toMatch(/^Provisional: the fit is off by 3\.4%/);
        expect(csNote({ ...fit, dPrimeM: 12.4, provisional: true })).toMatch(/^Provisional: D′ comes out at 12 m/);
        expect(csNote(fit)).toBe("The fit is steady: critical speed is off by about 1.2%.");
    });
    it("says what is missing", () => expect(csGap("NeedsEfforts")).toMatch(/best efforts of 2 to 15 minutes from two different runs/));
    it("says which of critical speed and Riegel did better on their own records", () =>
        expect(csComparison({ key: "5k", label: "5 km", csMissPct: 0.9, riegelMissPct: 2.4, checks: 6, better: "CriticalSpeed" })).toBe(
            "5 km: critical speed 0.9% off, Riegel 2.4% off over 6 of your records, so critical speed did better."));
});
