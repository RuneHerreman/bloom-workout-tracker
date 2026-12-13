import { describe, expect, it } from "vitest";
import { exportDays, foodRows, nutritionDayColumns, nutritionDayRows } from "./exportData.ts";
import type { ExportFoodLogOutput } from "../food/types.ts";

const entry = (name: string, loggedAt: string, extra = {}) => ({
    id: name, clientId: null, name, brand: null, foodId: "f", grams: 150, servingName: null, servingCount: null,
    nutrients: { kcal: 100, proteinG: 1, carbsG: 2, fatG: 3, fibreG: null }, per100G: null, loggedAt, ...extra,
});

const food: ExportFoodLogOutput = {
    expenditure: false,
    days: [{
        date: "2026-03-01", status: "Incomplete",
        entries: [
            entry("Late", "2026-03-01T19:00:00Z", { foodId: null, grams: null }),
            entry("=HYPERLINK(1)", "2026-03-01T07:00:00Z", { imported: true }),
        ],
        totals: { kcal: 200, proteinG: 2, carbsG: 4, fatG: 6, fibreG: null },
        targets: { from: "2026-03-01", kcal: 2000, proteinG: 150, carbsG: 200, fatG: 60 }, expenditureKcal: null,
    }, {
        date: "2026-03-02", status: "Complete", entries: [],
        totals: { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0, fibreG: null }, targets: null, expenditureKcal: 2400,
    }],
};

describe("food export", () => {
    it("writes one row per entry by time, with its amount and source", () => {
        const rows = foodRows(food);
        expect(rows.map(r => [r[2], r[4], r[11]])).toEqual([
            ["=HYPERLINK(1)", "150 g", "Imported"],
            ["Late", "Quick add", "Quick add"],
        ]);
    });

    it("leaves the expenditure column out when the estimate is off, and totals out of a day without food", () => {
        expect(nutritionDayColumns(false)).not.toContain("Expenditure (kcal)");
        const [first, second] = nutritionDayRows(food);
        expect(first).toHaveLength(10);
        expect(first![1]).toBe("No");
        expect(second!.slice(1, 6)).toEqual([null, null, null, null, null]);
        expect(nutritionDayRows({ ...food, expenditure: true })[1]!.at(-1)).toBe(2400);
    });

    it("asks for the days of the range", () => {
        const now = new Date(2026, 2, 31, 12);
        expect(exportDays("30d", now)).toEqual({ from: "2026-03-01", to: "2026-03-31" });
        expect(exportDays("all", now).from).toBe("1900-01-01");
    });
});
