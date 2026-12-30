import { expect, test } from "@playwright/test";
import { checkPage } from "./helpers.ts";

const day = (ago: number) => { const d = new Date(Date.now() - ago * 86_400_000); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

test.describe("on a graph", () => {
    test.beforeEach(() => test.skip(test.info().project.name.endsWith("-all-off"), "health data is off"));

    test("/insights/resting-hr (compare with another metric)", async ({ page }, info) => {
        await checkPage(page, "/insights/resting-hr?range=1M", info, async p => {
            await p.getByRole("button", { name: "Compare with" }).click();
            await p.getByRole("option", { name: "Sleep", exact: true }).click();
            await expect(p.locator(".overlay-pick.on")).toContainText("Sleep");
            await expect(p.getByLabel(/The grey line behind it is /).first()).toBeAttached();
        });
        await page.getByRole("button", { name: "Remove Sleep" }).click();
        await expect(page.getByRole("button", { name: "Compare with" })).toBeVisible();
    });

    test("/insights/resting-hr (a change that lasted)", async ({ page }, info) => {
        await page.route(url => url.pathname.endsWith("/api/health/lasting-change"), route => route.fulfill({ json: { change: { since: day(30), before: 56, after: 51 } } }));
        await checkPage(page, "/insights/resting-hr?range=3M", info, async p => {
            await expect(p.getByText(/^Lower since .+: 51 bpm, before 56 bpm$/)).toBeVisible();
        });
    });
});
