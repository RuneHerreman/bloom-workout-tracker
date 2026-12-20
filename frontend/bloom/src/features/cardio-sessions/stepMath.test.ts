import { describe, expect, it } from "vitest";
import type { Session } from "./api.ts";
import { formatClock, parseClock, quickSession, totals } from "./stepMath.ts";

const intervals: Session = {
    id: "a", name: "4 x 1 km", sport: "Run", date: null,
    blocks: [
        { repeats: 1, steps: [{ kind: "WarmUp", endsBy: "Time", amount: 600, target: "HeartRateZone", targetValue: 2 }] },
        { repeats: 4, steps: [
            { kind: "Work", endsBy: "Distance", amount: 1000, target: "Pace", targetValue: 245 },
            { kind: "Recovery", endsBy: "Time", amount: 120, target: "None", targetValue: null },
        ] },
        { repeats: 1, steps: [{ kind: "CoolDown", endsBy: "Time", amount: 600, target: "None", targetValue: null }] },
    ],
};

describe("totals", () => {
    it("unrolls repeats and falls back to the recent pace", () => {
        expect(totals(intervals, 360)).toEqual({ seconds: 2660, metres: 8667 });
    });
    it("counts only what it can without any pace", () => {
        expect(totals(intervals, null)).toEqual({ seconds: 600 + 4 * 120 + 600 + 4 * 245, metres: 4000 });
    });
    it("takes a swim's pace per 100 m and never a recent pace", () => {
        const swim: Session = { ...intervals, sport: "Swim", blocks: [{ repeats: 1, steps: [
            { kind: "Work", endsBy: "Distance", amount: 400, target: "Pace", targetValue: 100 },
            { kind: "Recovery", endsBy: "Time", amount: 30, target: "None", targetValue: null },
        ] }] };
        expect(totals(swim, 360)).toEqual({ seconds: 430, metres: 400 });
    });
});

describe("clock", () => {
    it("parses and formats", () => {
        expect(parseClock("4:05")).toBe(245);
        expect(parseClock("4:5")).toBeNull();
        expect(formatClock(245)).toBe("4:05");
        expect(formatClock(3725)).toBe("1:02:05");
    });
});

describe("quickSession", () => {
    it("is one step at the average pace", () => {
        const s = quickSession("q", "Run", 8000, 2700, "2027-01-05");
        expect(s.blocks).toHaveLength(1);
        expect(s.blocks[0].steps[0]).toMatchObject({ endsBy: "Distance", amount: 8000, target: "Pace", targetValue: 338 });
        expect(s.name).toBe("8 km");
    });
});
