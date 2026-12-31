import { describe, expect, it } from "vitest";
import { hasLiftStandards, hasRunStandards, liftDeciles, liftStandards, runStandard, runStandards } from "./standards.ts";
import { AGE_GROUPS, MIDDLE, RUN_STANDARDS, SPREAD, WEIGHTS } from "./tables.ts";

const BENCH = "019d059e-d220-71db-8a1a-ec7569490001", DEADLIFT = "019d059e-d220-71db-8a1a-ec7569490012", SQUAT = "019d059e-d220-71db-8a1a-ec7569490026";
const SEXES = ["Male", "Female"] as const;
const rising = (xs: readonly number[]) => xs.every((x, i) => !i || x >= xs[i - 1]);

describe("lift standards", () => {
    it("knows the three competition lifts only", () => {
        expect([BENCH, DEADLIFT, SQUAT].every(hasLiftStandards)).toBe(true);
        expect(hasLiftStandards("019d059e-d220-71db-8a1a-ec7569490013")).toBe(false);
        expect(liftDeciles("something else", "Male", 30, 80)).toBeNull();
    });

    it("cuts at the 10th, 50th and 90th percentile, with Novice at 70% of the 10th", () => {
        expect(liftStandards(liftDeciles(BENCH, "Male", 30, 78)!)).toEqual({ cuts: [68, 97, 124, 154] });
    });

    // A check against the published study of 809,986 entries: 90th percentile of men 18-35 as a share of body weight.
    it.each([[SQUAT, 2.83], [BENCH, 1.95], [DEADLIFT, 3.25]])("is close to the published 90th percentile (%s)", (lift, ratio) => {
        expect(Math.abs(liftDeciles(lift, "Male", 28, 83)![8] / 83 / ratio - 1)).toBeLessThan(0.05);
    });

    it("draws a line between weights and stops at the lightest and heaviest", () => {
        const at = (kg: number) => liftDeciles(SQUAT, "Female", 30, kg)![4];
        expect(at(63)).toBeGreaterThan(at(60));
        expect(at(63)).toBeLessThan(at(67));
        expect([at(30), at(200)]).toEqual([at(45), at(100)]);
    });

    it("asks less of the oldest, and says nothing under 18", () => {
        expect(liftDeciles(DEADLIFT, "Male", 65, 83)![4]).toBeLessThan(liftDeciles(DEADLIFT, "Male", 39, 83)![4]);
        expect(liftDeciles(DEADLIFT, "Male", 17, 83)).toBeNull();
        expect(liftDeciles(DEADLIFT, "Male", 95, 83)).not.toBeNull();
    });

    it("has a full table for everyone", () => {
        for (const sex of SEXES) for (const lift of ["squat", "bench", "deadlift"] as const) {
            expect(MIDDLE[sex][lift]).toHaveLength(WEIGHTS[sex].length);
            expect(rising(MIDDLE[sex][lift])).toBe(true);
            expect(SPREAD[sex][lift]).toHaveLength(AGE_GROUPS.length);
            for (const shares of SPREAD[sex][lift]) { expect(shares).toHaveLength(9); expect(rising(shares)).toBe(true); }
        }
    });
});

describe("run standards", () => {
    it("covers the road distances in the tables, from 18 to 100", () => {
        expect(["1mi", "5k", "10k", "half", "marathon"].every(hasRunStandards)).toBe(true);
        expect(["400m", "1k", "3k", "2mi", "power-20m"].some(hasRunStandards)).toBe(false);
        for (const sex of SEXES) for (const times of Object.values(RUN_STANDARDS[sex])) expect(times).toHaveLength(83);
        expect([runStandard("5k", "Male", 25), runStandard("5k", "Female", 25)]).toEqual([769, 834]);
        expect([runStandard("5k", "Male", 17), runStandard("5k", "Male", 101)]).toEqual([null, null]);
    });

    it("gives the older more time", () => {
        expect(runStandard("10k", "Female", 60)!).toBeGreaterThan(runStandard("10k", "Female", 40)!);
    });

    it("cuts at 40, 50, 60 and 70% of world-record speed", () => {
        expect(runStandards(769)).toEqual({ cuts: [1923, 1538, 1282, 1099], lowerIsBetter: true });
    });
});
