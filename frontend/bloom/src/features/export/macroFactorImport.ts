// Reads MacroFactor's exports (#68). The food log export (More → Data management → Export → Granular → Food log)
// has one row per food: Date, Time, Food Name, Serving Size, Serving Qty, Serving Weight (g), Calories (kcal),
// Fat (g), Carbs (g), Protein (g), Alcohol (g), then micronutrients. The quick export has a row per day with scale
// weight, trend weight, expenditure, calories and macros. Columns are found by name, so their order doesn't matter.

import { LB, type BodyUnit } from "./bodyImport.ts";
import { dayOf, detectDateOrder, timeOf, type DateOrder } from "./dates.ts";
import {t} from "../../i18n/index.ts";

type Cell = string | number;

export interface MacroFactorFood {
    name: string;
    /** When it was eaten, in UTC (the file has local wall-clock times). */
    loggedAt: string;
    kcal: number;
    proteinG: number;
    carbsG: number;
    fatG: number;
    fibreG: number | null;
    /** Sugars, saturated fat (g) and sodium (mg) by nutrient key, those the export has. */
    other?: Record<string, number>;
    grams: number | null;
    /** "serving", "slice", "tbsp" … when it was logged in servings; null when logged in grams. */
    servingName: string | null;
    servingCount: number | null;
}

export interface MacroFactorDay { date: string; entries: MacroFactorFood[] }

export interface ParsedMacroFactor {
    /** Which export it is: the food log has every food, the quick export a total per day. */
    kind: "food-log" | "quick-export";
    food: MacroFactorDay[];
    weights: { date: string; weightKg: number }[];
    expenditure: { date: string; kcal: number }[];
    weightUnit: BodyUnit | null;
    warnings: string[];
}

/** What the importer looks for, for the error on a file that isn't a MacroFactor export. */
export const MACROFACTOR_EXPECTED =
    t("Bloom reads MacroFactor's food log export (columns Date, Time, Food Name, Serving Size, Serving Qty, ") +
    "Serving Weight (g), Calories (kcal), Fat (g), Carbs (g), Protein (g)) and its quick export " +
    "(Date with Weight, Trend Weight or Expenditure).";

// MacroFactor's first header cell starts with a byte-order mark stored as three characters of text (sometimes as
// the real character), then "Date" in quotes. Drop both.
const BOM = new RegExp(`^(${String.fromCharCode(0xfeff)}|${String.fromCharCode(0xef, 0xbb, 0xbf)})+`);
const norm = (h: Cell) => String(h ?? "").replace(BOM, "").replace(/"/g, "").trim().toLowerCase();

function columns(header: Cell[]) {
    const h = header.map(norm);
    const find = (test: (s: string) => boolean) => h.findIndex(test);
    return {
        date: find(s => s === "date"),
        time: find(s => s === "time"),
        name: find(s => s === "food name"),
        servingSize: find(s => s === "serving size"),
        servingQty: find(s => s === "serving qty"),
        servingWeight: find(s => s.startsWith("serving weight")),
        kcal: find(s => /^(calories|energy)\b/.test(s)),
        protein: find(s => /^protein\b/.test(s)),
        carbs: find(s => /^carb(s|ohydrates?)?\b/.test(s)),
        fat: find(s => /^fat\b/.test(s)),
        fibre: find(s => /^fib(er|re)\b/.test(s)),
        sugars: find(s => /^sugars?\b(?!.*alcohol)/.test(s)),
        saturated: find(s => /^(saturated( fat)?|sat\.? fat)\b/.test(s)),
        sodium: find(s => /^sodium\b/.test(s)),
        expenditure: find(s => /expenditure/.test(s)),
        trendWeight: find(s => /trend weight/.test(s)),
        scaleWeight: find(s => /^(scale )?weight\b/.test(s) && !/trend/.test(s)),
        headers: h,
    };
}

type Columns = ReturnType<typeof columns>;

const isFoodLog = (c: Columns) => c.date >= 0 && c.name >= 0 && c.kcal >= 0 && c.protein >= 0 && c.carbs >= 0 && c.fat >= 0;
const isQuickExport = (c: Columns) => c.date >= 0 && c.name < 0 && (c.expenditure >= 0 || c.trendWeight >= 0);

/** Whether a sheet's header row is one of MacroFactor's exports. */
export function isMacroFactorTable(header: Cell[]): boolean {
    const c = columns(header);
    return isFoodLog(c) || isQuickExport(c);
}

const num = (v: Cell | undefined): number | null => {
    if (v === undefined || v === null || v === "") return null;
    const n = typeof v === "number" ? v : Number(String(v).trim().replace(",", "."));
    return Number.isFinite(n) ? n : null;
};
const round1 = (n: number) => Math.round(n * 10) / 10;
const pad = (n: number) => String(n).padStart(2, "0");
const isoDay = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

function weightUnit(header: string | undefined): BodyUnit | null {
    if (!header) return null;
    if (/\blbs?\b|pound/.test(header)) return "lb";
    if (/\bkg\b|kilo/.test(header)) return "kg";
    return null;
}

/**
 * Rows of a MacroFactor export (header first) → food, weights and expenditure per day. Throws when the header
 * isn't one of MacroFactor's; rows that can't be read are skipped with a warning.
 */
export function parseMacroFactor(rows: Cell[][], options: { dateOrder?: DateOrder } = {}): ParsedMacroFactor {
    const c = columns(rows[0] ?? []);
    const kind = isFoodLog(c) ? "food-log" : isQuickExport(c) ? "quick-export" : null;
    if (!kind) throw new Error(t("This isn't a MacroFactor export. {MACROFACTOR_EXPECTED}", { MACROFACTOR_EXPECTED }));

    const body = rows.slice(1).filter(r => r.some(v => v !== "" && v !== null && v !== undefined));
    const order = options.dateOrder ?? detectDateOrder(body.map(r => r[c.date])).order ?? "dmy";
    const warnings: string[] = [];
    const days = new Map<string, MacroFactorFood[]>();
    const weights = new Map<string, number>();
    const expenditure = new Map<string, number>();
    const unit = weightUnit(c.headers[c.scaleWeight >= 0 ? c.scaleWeight : c.trendWeight]);

    body.forEach((r, i) => {
        const line = i + 2;
        const day = dayOf(r[c.date], order);
        if (!day) { warnings.push(t("Row {line}: \"{value}\" isn't a date.", { line, value: r[c.date] })); return; }
        const date = isoDay(day);

        if (kind === "food-log") {
            const name = String(r[c.name] ?? "").trim();
            const kcal = num(r[c.kcal]);
            if (!name || kcal === null) { warnings.push(t("Row {line}: no food name or calories.", { line })); return; }
            const [h, m] = c.time >= 0 && r[c.time] !== "" ? timeOf(r[c.time]) : [12, 0];
            const qty = c.servingQty >= 0 ? num(r[c.servingQty]) : null;
            const each = c.servingWeight >= 0 ? num(r[c.servingWeight]) : null;
            const size = c.servingSize >= 0 ? String(r[c.servingSize] ?? "").trim() : "";
            const grams = qty !== null && each !== null && qty * each > 0 ? round1(qty * each) : null;
            const inGrams = /^(g|grams?)$/i.test(size);
            const other: Record<string, number> = {};
            for (const key of ["sugars", "saturated", "sodium"] as const) {
                const v = c[key] >= 0 ? num(r[c[key]]) : null;
                if (v !== null && v >= 0) other[key] = v;
            }
            const entry: MacroFactorFood = {
                name,
                loggedAt: new Date(day.getFullYear(), day.getMonth(), day.getDate(), h, m).toISOString(),
                kcal: Math.max(0, kcal),
                proteinG: Math.max(0, num(r[c.protein]) ?? 0),
                carbsG: Math.max(0, num(r[c.carbs]) ?? 0),
                fatG: Math.max(0, num(r[c.fat]) ?? 0),
                fibreG: c.fibre >= 0 ? num(r[c.fibre]) : null,
                ...(Object.keys(other).length > 0 ? { other } : {}),
                grams,
                servingName: grams !== null && size && !inGrams ? size : null,
                servingCount: grams !== null && size && !inGrams ? qty : null,
            };
            const list = days.get(date) ?? [];
            list.push(entry);
            days.set(date, list);
            return;
        }

        const scale = c.scaleWeight >= 0 ? num(r[c.scaleWeight]) : null;
        if (scale !== null && scale > 0) weights.set(date, round1(unit === "lb" ? scale * LB : scale));
        const tdee = c.expenditure >= 0 ? num(r[c.expenditure]) : null;
        if (tdee !== null && tdee > 0) expenditure.set(date, Math.round(tdee));
    });

    const byDate = <T,>(m: Map<string, T>) => [...m.entries()].sort(([a], [b]) => a.localeCompare(b));
    return {
        kind,
        food: byDate(days).map(([date, entries]) => ({ date, entries })),
        weights: byDate(weights).map(([date, weightKg]) => ({ date, weightKg })),
        expenditure: byDate(expenditure).map(([date, kcal]) => ({ date, kcal })),
        weightUnit: unit,
        warnings,
    };
}
