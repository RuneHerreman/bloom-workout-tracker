import { describe, expect, it } from "vitest";
import { against, formatKg, formatMinutes, formatNumber, percentChange, signed } from "./format.ts";

describe("review formatting", () => {
    it("drops needless decimals", () => {
        expect(formatNumber(3)).toBe("3");
        expect(formatNumber(2.5)).toBe("2.5");
        expect(formatNumber(1234.56)).toBe("1,234.6");
    });

    it("signs deltas with a real minus and calls rounding to nothing zero", () => {
        expect(signed(3)).toBe("+3");
        expect(signed(-2.5)).toBe("−2.5");
        expect(signed(0)).toBe("0");
        expect(signed(0.04)).toBe("0");
    });

    it("only compares figures that both exist", () => {
        expect(percentChange(6, 5)).toBe(20);
        expect(percentChange(4, 5)).toBe(-20);
        expect(percentChange(0, 5)).toBeUndefined();
        expect(percentChange(5, 0)).toBeUndefined();
    });

    it("leaves the average out without history", () => {
        expect(against("5", "4.5")).toBe("5 last week · avg 4.5");
        expect(against("5", null)).toBe("5 last week");
    });

    it("writes volume and sleep for people", () => {
        expect(formatKg(950)).toBe("950 kg");
        expect(formatKg(12_340)).toBe("12.3 t");
        expect(formatMinutes(450)).toBe("7 h 30 m");
        expect(formatMinutes(45)).toBe("45 m");
    });
});
