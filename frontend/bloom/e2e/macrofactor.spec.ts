import { expect, test, type Page } from "@playwright/test";
import { buildXlsx } from "../src/features/export/xlsx.ts";
import { checkPage } from "./helpers.ts";

// #68: a MacroFactor food log export, read in the browser and sent to the API. The rows are made up; the header is
// the real one up to Fiber (g). The POST is answered here, so the e2e user's food log stays as it is.
const HEADER = ["Date", "Time", "Food Name", "Serving Size", "Serving Qty", "Serving Weight (g)", "Calories (kcal)", "Fat (g)",
    "Carbs (g)", "Protein (g)", "Alcohol (g)", "Fiber (g)"];
// 46357 = 1 Dec 2026, 46358 = 2 Dec 2026.
const ROWS = [
    [46357, 0.35, "Skyr Natural", "g", 470, 1, 291, 1, 19, 52, 0, ""],
    [46357, 0.5, "Penne", "g", 120, 1, 429, 2, 90, 15, 0, 3.6],
    [46358, 0.3, "Gouda Young", "slices", 3, 40, 413, 33.5, 0.6, 27.7, 0, ""],
];

async function file(name: string, sheetRows: (string | number)[][]) {
    const blob = buildXlsx([{ name: "Sheet1", rows: sheetRows }]);
    return { name, mimeType: blob.type, buffer: Buffer.from(await blob.arrayBuffer()) };
}

async function openImport(page: Page) {
    await page.getByRole("button", { name: "Food actions" }).click();
    await page.getByRole("button", { name: "Import from MacroFactor" }).click();
    await expect(page.getByRole("heading", { name: "Import from MacroFactor" })).toBeVisible();
}

test.describe("macrofactor import", () => {
    test("/food (MacroFactor import: review and import a food log)", async ({ page }, info) => {
        test.skip(info.project.name.endsWith("-all-off"), "nutrition is off for this user");
        await page.route(url => url.pathname.endsWith("/api/food/import/macrofactor"), route => route.fulfill({
            json: {
                batchId: "8f1c2a4e-1b2c-4d5e-8f90-123456789abc",
                foodDays: { added: 2, updated: 0, skipped: 0 },
                foodEntries: 3,
                weights: { added: 0, updated: 0, skipped: 0 },
                expenditureDays: 0,
                failures: [],
            },
        }));
        await checkPage(page, "/food", info, async p => {
            await openImport(p);
            await p.locator("input[type=file]").setInputFiles(await file("MacroFactor-20261203.xlsx", [HEADER, ...ROWS]));
            await expect(p.getByRole("region", { name: "Most recent days" })).toBeVisible();
            await p.getByRole("button", { name: "Import 2 days of food" }).click();
            await expect(p.getByRole("heading", { name: "2 days of food imported" })).toBeVisible();
            await expect(p.getByText("3 foods in your food log")).toBeVisible();
        });
    });

    test("/food (MacroFactor import: another file says what was expected)", async ({ page }, info) => {
        test.skip(info.project.name.endsWith("-all-off"), "nutrition is off for this user");
        await checkPage(page, "/food", info, async p => {
            await openImport(p);
            await p.locator("input[type=file]").setInputFiles(await file("workouts.xlsx", [["Date", "Workout", "Exercise"], ["2026-12-01", "Push", "Bench"]]));
            await expect(p.getByText(/This isn't a MacroFactor export\..*Food Name/)).toBeVisible();
        });
    });

    test("/food (MacroFactor import: hidden with nutrition off)", async ({ page }, info) => {
        test.skip(!info.project.name.endsWith("-all-off"), "only for the user with everything off");
        await page.goto("/import?from=macrofactor");
        await expect(page.getByRole("heading", { name: "Import", exact: true })).toBeVisible();
        await expect(page.getByRole("heading", { name: "Import from MacroFactor" })).toHaveCount(0);
        await expect(page.getByText("MacroFactor")).toHaveCount(0);
    });
});
