import { describe, expect, it } from "vitest";
import { bucketize, bucketLabel, bucketStarts, rangeStart, shiftWindow, windowLabel } from "./range.ts";

describe("range", () => {
    it("ends ranges today and counts back by calendar months", () => {
        expect(rangeStart("1W", "2026-12-10")).toBe("2026-12-04");
        expect(rangeStart("3M", "2026-12-10")).toBe("2026-09-11");
        expect(rangeStart("1Y", "2026-12-10")).toBe("2025-12-11");
        expect(rangeStart("All", "2026-12-10")).toBeNull();
    });

    it("starts weeks on Monday and months on the 1st", () => {
        expect(bucketStarts("2026-12-03", "2026-12-16", "Week")).toEqual(["2026-11-30", "2026-12-07", "2026-12-14"]);
        expect(bucketStarts("2026-10-15", "2026-12-01", "Month")).toEqual(["2026-10-01", "2026-11-01", "2026-12-01"]);
        expect(bucketLabel("2025-03-01", "Month")).toBe("March 2025");
    });

    it("averages readings per bucket and leaves empty buckets null", () => {
        const rows = [{ d: "2026-12-01", v: 80 }, { d: "2026-12-02", v: 82 }, { d: "2026-12-15", v: 79 }];
        expect(bucketize(rows, r => r.d, r => r.v, "2026-11-30", "2026-12-20", "Week").map(b => b.value)).toEqual([81, null, 79]);
    });
});

describe("period stepper", () => {
    it("steps a window back and forward by its own length", () => {
        expect(shiftWindow("2026-12-14", "1W", -1)).toBe("2026-12-07");
        expect(shiftWindow("2026-12-14", "1M", -1)).toBe("2026-11-14");
        expect(shiftWindow("2026-12-14", "3M", -1)).toBe("2026-09-14");
        expect(shiftWindow("2026-12-14", "1Y", -1)).toBe("2025-12-14");
        expect(shiftWindow("2026-11-14", "1M", 1)).toBe("2026-12-14");
    });
    it("names the window with as little as it needs", () => {
        expect(windowLabel("2026-11-15", "2026-12-14")).toMatch(/^15 Nov – 14 Dec( 2026)?$/);
        expect(windowLabel("2025-12-15", "2026-12-14")).toBe("15 Dec 2025 – 14 Dec 2026");
    });
});
