import { expect, test, type Page } from "@playwright/test";
import { checkPage } from "./helpers.ts";
import { settle } from "./layout.ts";
import { recordsFixture } from "./activityFixture.ts";

// Steps, sleep, resting HR and HRV live on a tab of Insights (Health data module). global-setup.ts seeds 60 days.
test.describe("insights health tab", () => {
    test("/insights (health)", async ({ page }, info) => {
        const allOff = info.project.name.endsWith("-all-off");
        await checkPage(page, "/insights", info, async p => {
            const tab = p.getByRole("tab", { name: "Health" });
            if (allOff) {
                // Module off: the tab is hidden, and the data stays for when it's turned back on.
                await expect(tab).toHaveCount(0);
                return;
            }
            await tab.click();
            await expect(p.getByRole("heading", { name: "Resting heart rate" })).toBeVisible();
            await expect(p.locator(".health-chart")).toHaveCount(4);
            await expect(p.getByText("7-day average").first()).toBeVisible();
        });
    });

    // The suite runs light; the health charts' colours (band, goal, bars) are checked against dark surfaces here.
    test("/insights (health, dark)", async ({ page }, info) => {
        test.skip(info.project.name.endsWith("-all-off"), "the Health tab is hidden with the module off");
        await page.addInitScript(() => localStorage.setItem("theme", "dark"));
        await checkPage(page, "/insights", info, async p => {
            await p.getByRole("tab", { name: "Health" }).click();
            await expect(p.locator("html")).toHaveClass(/dark/);
            await expect(p.locator(".health-chart")).toHaveCount(4);
        });
    });

    test("/insights (health, no data)", async ({ page }, info) => {
        test.skip(info.project.name.endsWith("-all-off"), "the Health tab is hidden with the module off");
        await page.route(url => url.pathname.endsWith("/api/health"), route => route.fulfill({ json: { activity: [], sleep: [], heart: [] } }));
        await checkPage(page, "/insights", info, async p => {
            await p.getByRole("tab", { name: "Health" }).click();
            await expect(p.getByRole("heading", { name: "No health data yet" })).toBeVisible();
            await expect(p.getByRole("link", { name: "Profile → Access tokens" })).toBeVisible();
        });
    });
});

// Personal records over every GPS activity sit on the Cardio tab of Insights.
test.describe("insights personal records", () => {
    const mockRecords = (page: Page) => page.route(url => url.pathname.endsWith("/api/routes/best-efforts"), route => route.fulfill({ json: recordsFixture() }));

    test("/insights (cardio, personal records)", async ({ page }, info) => {
        test.skip(info.project.name.endsWith("-all-off"), "the Cardio tab is hidden with the module off");
        await mockRecords(page);
        await checkPage(page, "/insights", info, async p => {
            await p.getByRole("tab", { name: "Cardio" }).click();
            const panel = p.getByTestId("personal-records");
            await expect(panel).toBeVisible();
            await expect(panel.getByTestId("record-5k")).toContainText("26:25");
            await expect(panel.getByTestId("record-5k")).toContainText("Improved 1 time");
            await expect(panel.getByTestId("record-power-20m")).toContainText("262 W");
            await expect(panel.getByRole("heading", { name: "Cycling" })).toBeVisible();
            await expect(panel.getByTestId("pr-badge")).toHaveCount(1);   // only the 5 km, set inside the period
        });
    });

    test("/insights (cardio, personal records, dark)", async ({ page }, info) => {
        test.skip(info.project.name.endsWith("-all-off"), "the Cardio tab is hidden with the module off");
        await mockRecords(page);
        await page.addInitScript(() => localStorage.setItem("theme", "dark"));
        await checkPage(page, "/insights", info, async p => {
            await p.getByRole("tab", { name: "Cardio" }).click();
            await expect(p.locator("html")).toHaveClass(/dark/);
            await expect(p.getByTestId("personal-records")).toBeVisible();
        });
    });

    test("the records stay, the PR badge goes when PR celebrations are off", async ({ page }, info) => {
        test.skip(info.project.name.endsWith("-all-off"), "the Cardio tab is hidden with the module off");
        await mockRecords(page);
        await page.route(url => url.pathname.endsWith("/api/users/me/preferences"), async route => {
            if (route.request().method() !== "GET") return route.continue();
            const body = await (await route.fetch()).json();
            await route.fulfill({ json: { ...body, feedback: { ...body.feedback, prCelebrations: false } } });
        });
        await page.goto("/insights");
        await settle(page);
        await page.getByRole("tab", { name: "Cardio" }).click();
        await expect(page.getByTestId("record-5k")).toBeVisible();
        await expect(page.getByTestId("pr-badge")).toHaveCount(0);
    });
});
