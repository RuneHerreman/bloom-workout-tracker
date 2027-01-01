import { expect, test } from "@playwright/test";

// Macros, fuel and 1RM are tabs on one page; the layout of each is covered by layout.spec.ts.
test.describe("calculators", () => {
    test("old addresses open their tab, with what was filled in", async ({ page }, info) => {
        test.skip(info.project.name.endsWith("-all-off"), "most tabs are off");
        for (const [from, tab] of [["macro-calculator", "Macros"], ["one-rep-max", "1RM"], ["cardio-fuel?sport=Cycling&time=2:10", "Fuel"]]) {
            await page.goto(`/tools/${from}`);
            await expect(page.getByRole("tab", { name: tab, exact: true })).toHaveAttribute("aria-selected", "true");
        }
        await expect(page.getByRole("radio", { name: "Cycling" })).toBeChecked();
        await expect(page.getByText("2:10").first()).toBeVisible();
        await page.getByRole("tab", { name: "1RM" }).click();
        await expect(page).toHaveURL(/\/calculators\/1rm$/);
    });

    test("a calculator that's turned off has no tab", async ({ page }, info) => {
        test.skip(!info.project.name.endsWith("-all-off"), "for a user with everything off");
        await page.goto("/calculators");
        await expect(page).toHaveURL(/\/calculators\/1rm$/);
        await expect(page.getByRole("region", { name: "Estimated one rep max" })).toBeVisible();
        await expect(page.getByRole("tab", { name: "Fuel" })).toHaveCount(0);
        await page.goto("/calculators/fuel");
        await expect(page.getByText("Fuel is turned off. Your data is still there.")).toBeVisible();
    });
});
