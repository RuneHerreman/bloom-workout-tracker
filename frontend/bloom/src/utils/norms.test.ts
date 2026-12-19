import { describe, expect, it } from "vitest";
import { ageBand, ageOn, standing, typicalRange } from "./norms.ts";

describe("norms", () => {
    it("covers 20 to 79 only", () => {
        expect(ageBand(19)).toBeNull();
        expect(ageBand(20)).toBe(20);
        expect(ageBand(39)).toBe(30);
        expect(ageBand(79)).toBe(70);
        expect(ageBand(80)).toBeNull();
    });
    it("works out age on a date", () => {
        expect(ageOn("2000-06-15", new Date(2026, 5, 14))).toBe(25);
        expect(ageOn("2000-06-15", new Date(2026, 5, 15))).toBe(26);
        expect(ageOn("", new Date())).toBeNull();
    });
    it("lands exactly on a published cut point", () => {
        expect(standing("vo2Max", 45.4, "Male", 25)?.percentile).toBe(60);
        expect(standing("vo2Max", 43.9, "Female", 25)?.percentile).toBe(80);
    });
    it("interpolates between cut points", () => {
        expect(standing("vo2Max", 48.25, "Male", 25)?.percentile).toBe(70);
    });
    it("says 'below 40' rather than inventing a percentile, and caps at 95", () => {
        expect(standing("vo2Max", 30, "Male", 25)).toMatchObject({ percentile: 40, below40: true });
        expect(standing("vo2Max", 70, "Male", 25)?.percentile).toBe(95);
    });
    it("compares nothing without sex, age or a covered band", () => {
        expect(standing("vo2Max", 45, null, 25)).toBeNull();
        expect(standing("vo2Max", 45, "Male", null)).toBeNull();
        expect(standing("vo2Max", 45, "Male", 15)).toBeNull();
        expect(typicalRange("vo2Max", undefined, 25)).toBeNull();
    });
    it("gives the typical range for the band", () => {
        expect(typicalRange("vo2Max", "Female", 35)).toEqual({ from: 34.4, to: 42.4 });
    });
});
