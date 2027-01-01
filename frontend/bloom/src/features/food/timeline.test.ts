import { describe, expect, it } from "vitest";
import { daysBetween, atTime, defaultTime, hourOf, mondayOf, shiftDate, timelineHours } from "./timeline.ts";
import { describeAmount } from "./foodMath.ts";

const n = (kcal: number) => ({ kcal, proteinG: 1, carbsG: 2, fatG: 3, fibreG: null });
const at = (h: number, m = 0) => atTime("2026-12-06", h, m).toISOString();

describe("food timeline", () => {
    it("shows every waking hour, plus hours outside them that have food, with each hour's totals", () => {
        const hours = timelineHours([
            { loggedAt: at(8, 25), nutrients: n(100) },
            { loggedAt: at(8, 0), nutrients: n(50) },
            { loggedAt: at(23, 30), nutrients: n(200) },
        ], 7, 10);

        expect(hours.map(h => h.hour)).toEqual([7, 8, 9, 10, 23]);
        const eight = hours[1];
        expect(eight.entries.map(e => e.nutrients.kcal)).toEqual([50, 100]); // by time
        expect(eight.totals).toMatchObject({ kcal: 150, proteinG: 2, carbsG: 4, fatG: 6 });
        expect(hours[0].entries).toEqual([]);
    });

    it("puts an entry without a time at the fallback hour", () => {
        expect(hourOf({ loggedAt: "" }, 12)).toBe(12);
        expect(hourOf({ loggedAt: at(9, 59) })).toBe(9);
    });

    it("adds new food now on today, at noon on other days", () => {
        const now = new Date(2026, 11, 6, 15, 40);
        expect(defaultTime("2026-12-06", "2026-12-06", now)).toEqual(new Date(2026, 11, 6, 15, 40));
        expect(defaultTime("2026-12-01", "2026-12-06", now)).toEqual(new Date(2026, 11, 1, 12, 0));
    });

    it("finds the Monday of a week and shifts dates across months", () => {
        expect(mondayOf("2026-12-06")).toBe("2026-11-30"); // a Sunday
        expect(mondayOf("2026-11-30")).toBe("2026-11-30");
        expect(shiftDate("2026-11-30", 7)).toBe("2026-12-07");
        expect(shiftDate("2026-03-01", -1)).toBe("2026-02-28");
    });
});

describe("daysBetween", () => {
    it("counts whole days, over the clock changes and a new year too", () => {
        expect(daysBetween("2027-01-01", "2027-04-01")).toBe(90);
        expect(daysBetween("2026-12-31", "2027-01-01")).toBe(1);
        expect(daysBetween("2027-01-10", "2027-01-03")).toBe(-7);
    });
});

describe("describeAmount", () => {
    const imported = { foodId: null, grams: 470, servingName: null, servingCount: null, imported: true };
    it("names the source unless asked not to", () => {
        expect(describeAmount(imported)).toContain("MacroFactor");
        expect(describeAmount(imported, { source: false })).toBe("470 g");
    });
});
