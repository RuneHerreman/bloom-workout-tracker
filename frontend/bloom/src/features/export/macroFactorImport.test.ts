import { describe, expect, it } from "vitest";
import { isMacroFactorTable, parseMacroFactor } from "./macroFactorImport.ts";
import { isBodyTable } from "./bodyImport.ts";

// The header row of a real MacroFactor food log export. Its first cell is a byte-order mark stored as text, then "Date" in quotes.
const FOOD_LOG_HEADER = [
    `${String.fromCharCode(0xef, 0xbb, 0xbf)}"Date"`, "Time", "Food Name", "Serving Size", "Serving Qty", "Serving Weight (g)", "Calories (kcal)", "Fat (g)",
    "Carbs (g)", "Protein (g)", "Alcohol (g)", "B12, Cobalamin (mcg)", "B1, Thiamine (mg)", "B2, Riboflavin (mg)", "B3, Niacin (mg)",
    "B5, Pantothenic Acid (mg)", "B6, Pyridoxine (mg)", "Caffeine (mg)", "Calcium (mg)", "Cholesterol (mg)", "Choline (mg)",
    "Copper (mg)", "Cysteine (g)", "Monounsaturated Fat (g)", "Polyunsaturated Fat (g)", "Saturated Fat (g)", "Trans Fat (g)",
    "Fiber (g)", "Folate (mcg)", "Histidine (g)", "Iron (mg)", "Isoleucine (g)", "Leucine (g)", "Lysine (g)", "Magnesium (mg)",
    "Manganese (mg)", "Methionine (g)", "Omega-3 ALA (g)", "Omega-3 DHA (g)", "Omega-3 EPA (g)", "Omega-3 (g)", "Omega-6 (g)",
    "Phenylalanine (g)", "Phosphorus (mg)", "Potassium (mg)", "Selenium (mcg)", "Sodium (mg)", "Starch (g)", "Sugars (g)",
    "Sugars Added (g)", "Threonine (g)", "Tryptophan (g)", "Tyrosine (g)", "Valine (g)", "Vitamin A (mcg)", "Vitamin C (mg)",
    "Vitamin D (mcg)", "Vitamin E (mg)", "Vitamin K (mcg)", "Water (g)", "Zinc (mg)",
];

/** A food log row: Excel serial date, day-fraction time, then the columns up to Fiber (g). */
function row(serial: number, time: number, name: string, size: string, qty: number, each: number, kcal: number, fat: number, carbs: number, protein: number, fibre: number | "" = "") {
    const r: (string | number)[] = new Array(FOOD_LOG_HEADER.length).fill("");
    [r[0], r[1], r[2], r[3], r[4], r[5], r[6], r[7], r[8], r[9]] = [serial, time, name, size, qty, each, kcal, fat, carbs, protein];
    r[27] = fibre;
    return r;
}

// 46357 = 1 Dec 2026, 46358 = 2 Dec 2026; 0.35 of a day = 08:24.
const FOOD_LOG = [
    FOOD_LOG_HEADER,
    row(46357, 0.35, "Skyr Natural", "g", 470, 1, 291, 1, 19, 52),
    row(46357, 0.35, "Protein Granola", "serving", 2, 15, 140, 8, 13, 6, 2.5),
    row(46357, 0.5, "Penne", "g", 120, 1, 429, 2, 90, 15, 3.6),
    row(46358, 0.3, "Gouda Young", "slices", 3, 40, 413, 33.5, 0.6, 27.7),
];

describe("MacroFactor food log export", () => {
    it("is recognised, and not mistaken for a weight log because of Serving Weight (g)", () => {
        expect(isMacroFactorTable(FOOD_LOG_HEADER)).toBe(true);
        expect(isBodyTable(FOOD_LOG_HEADER)).toBe(true); // why MacroFactor is checked first
    });

    it("also reads a header whose byte-order mark is the real character", () => {
        expect(isMacroFactorTable([`${String.fromCharCode(0xfeff)}"Date"`, ...FOOD_LOG_HEADER.slice(1)])).toBe(true);
    });

    it("groups the foods by day, with their time, totals and amount", () => {
        const mf = parseMacroFactor(FOOD_LOG);

        expect(mf.kind).toBe("food-log");
        expect(mf.food.map(d => [d.date, d.entries.length])).toEqual([["2026-12-01", 3], ["2026-12-02", 1]]);
        const [skyr, granola] = mf.food[0].entries;
        expect(skyr).toMatchObject({ name: "Skyr Natural", kcal: 291, proteinG: 52, carbsG: 19, fatG: 1, fibreG: null, grams: 470, servingName: null, servingCount: null });
        expect(new Date(skyr.loggedAt).getHours()).toBe(8);
        expect(new Date(skyr.loggedAt).getMinutes()).toBe(24);
        expect(granola).toMatchObject({ grams: 30, servingName: "serving", servingCount: 2, fibreG: 2.5 });
        expect(mf.weights).toEqual([]);
        expect(mf.warnings).toEqual([]);
    });

    it("keeps sugars, saturated fat and sodium when the export has them", () => {
        const mf = parseMacroFactor([
            ["Date", "Food Name", "Calories (kcal)", "Fat (g)", "Carbs (g)", "Protein (g)", "Sugar Alcohols (g)", "Sugars (g)", "Saturated Fat (g)", "Sodium (mg)"],
            ["2026-12-01", "Cheese", 200, 16, 1, 13, 9, 0.5, 10, 700],
            ["2026-12-01", "Water", 0, 0, 0, 0, "", "", "", ""],
        ]);
        const [cheese, water] = mf.food[0].entries;
        expect(cheese.other).toEqual({ sugars: 0.5, saturated: 10, sodium: 700 });
        expect(water.other).toBeUndefined();
    });

    it("skips rows it can't read, with a warning", () => {
        const mf = parseMacroFactor([FOOD_LOG_HEADER, row(46357, 0.3, "", "g", 1, 1, 10, 0, 0, 0), ["not a date", 0.3, "Bread"]]);
        expect(mf.food).toEqual([]);
        expect(mf.warnings).toHaveLength(2);
    });
});

describe("MacroFactor quick export", () => {
    it("reads scale weight and expenditure per day, converting pounds", () => {
        const mf = parseMacroFactor([
            ["Date", "Expenditure", "Trend Weight (lbs)", "Weight (lbs)", "Calories (kcal)", "Protein (g)", "Fat (g)", "Carbs (g)"],
            ["2026-12-01", 2279, 177.4, 177.2, 1727, 140, 57, 161],
            ["2026-12-02", 2281.6, 177.3, "", 1650, 130, 50, 160],
        ]);
        expect(mf.kind).toBe("quick-export");
        expect(mf.weights).toEqual([{ date: "2026-12-01", weightKg: 80.4 }]);
        expect(mf.expenditure).toEqual([{ date: "2026-12-01", kcal: 2279 }, { date: "2026-12-02", kcal: 2282 }]);
        expect(mf.food).toEqual([]);
    });
});

describe("a file that isn't a MacroFactor export", () => {
    it("says which columns were expected", () => {
        expect(isMacroFactorTable(["Date", "Weight"])).toBe(false);
        expect(() => parseMacroFactor([["Date", "Workout", "Exercise"]])).toThrow(/Food Name.*Calories \(kcal\).*Expenditure/s);
    });
});
