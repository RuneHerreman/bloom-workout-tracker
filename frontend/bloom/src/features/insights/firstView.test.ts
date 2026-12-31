import { describe, expect, it } from "vitest";
import { rangeOf } from "./metric/useRange.ts";
import { lastNightPath, METRIC_BY_KEY, type MetricKey } from "./metrics.ts";

const first = (key: MetricKey, query = "") => rangeOf(METRIC_BY_KEY[key], new URLSearchParams(query));

describe("the first view of a metric", () => {
    it("is a week for what you do every day", () => {
        for (const key of ["sleep", "steps", "calories", "macros", "protein", "protein-per-kg", "energy-balance"] as const) expect(first(key), key).toBe("1W");
    });

    it("is a month for what only means something against your normal", () => {
        for (const key of ["hrv", "resting-hr", "spo2", "respiratory-rate"] as const) expect(first(key), key).toBe("1M");
    });

    it("is the day for heart rate, which has a curve inside it", () => expect(first("heart-rate")).toBe("1D"));

    it("gives way to the range in the address, unless that isn't one", () => {
        expect(first("sleep", "range=3M")).toBe("3M");
        expect(first("heart-rate", "range=1M")).toBe("1M");
        expect(first("sleep", "range=2W")).toBe("1W");
    });

    it("is the night itself from last night's number", () => expect(first("sleep", lastNightPath().split("?")[1])).toBe("1D"));
});
