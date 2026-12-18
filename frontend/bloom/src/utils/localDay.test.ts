import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { atLocalMidnight, localDay } from "./localDay.ts";

const before = process.env.TZ;
afterAll(() => { process.env.TZ = before; });

describe("local days", () => {
    describe("in Brussels", () => {
        beforeAll(() => { process.env.TZ = "Europe/Brussels"; });

        it("puts 00:30 local time on that day, not the UTC day before", () => {
            expect(localDay("2026-12-10T23:30:00Z")).toBe("2026-12-11");
            expect(localDay(new Date(2026, 11, 11, 0, 30))).toBe("2026-12-11");
        });
    });

    describe("in New York", () => {
        beforeAll(() => { process.env.TZ = "America/New_York"; });

        it("names a day by its own date, as a screen reader reads it", () => {
            const label = atLocalMidnight("2026-12-11").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
            expect(label).toBe("11 Dec 2026");
            // The bug: a date-only string is UTC midnight, which is the evening before here.
            expect(new Date("2026-12-11").toLocaleDateString("en-GB", { day: "numeric" })).toBe("10");
        });

        it("keeps a late evening on the same local day", () => {
            expect(localDay("2026-12-11T03:00:00Z")).toBe("2026-12-10");
        });
    });
});
