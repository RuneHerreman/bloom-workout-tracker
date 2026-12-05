import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { findLayoutIssues, formatIssues, settle } from "./layout.ts";
import { appRoutes, publicRoutes } from "./routes.ts";

/**
 * For every page × every viewport project:
 *   1. nothing is clipped or scrolls sideways, text isn't cut, touch targets are big enough (layout.ts)
 *   2. no serious/critical WCAG 2.2 AA violations (axe-core)
 *   3. a full-page screenshot is attached to the HTML report, for eyeballing the flow per band
 */
async function checkPage(page: Page, path: string, testInfo: TestInfo, interact?: (page: Page) => Promise<void>) {
    const errors: string[] = [];
    page.on("pageerror", e => errors.push(e.message));

    await page.goto(path);
    await settle(page);
    expect(new URL(page.url()).pathname, "page redirected; is the seed user logged in?").toBe(path);

    if (interact) {
        await interact(page);
        await settle(page);
    }

    await testInfo.attach("full-page", { body: await page.screenshot({ fullPage: true }), contentType: "image/png" });

    const touch = !!testInfo.project.use.hasTouch;
    const issues = await findLayoutIssues(page, { touch });
    // Soft assertions: one run reports layout, a11y and runtime errors together. Counts keep the output
    // to our own readable message instead of a deep-equality dump.
    expect.soft(issues.length, `Layout issues on ${path} at ${testInfo.project.name}:\n${formatIssues(issues)}\n`).toBe(0);

    const axe = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
        .analyze();
    const blocking = axe.violations.filter(v => v.impact === "serious" || v.impact === "critical");
    const summary = blocking.map(v => `  [axe:${v.id}] ${v.help}\n      ${v.nodes.slice(0, 4).map(n => n.target.join(" ")).join("\n      ")}`).join("\n");
    expect.soft(blocking.length, `Accessibility violations on ${path} at ${testInfo.project.name}:\n${summary}\n`).toBe(0);

    expect.soft(errors, "uncaught errors in the page").toEqual([]);
}

test.describe("public pages", () => {
    test.use({ storageState: { cookies: [], origins: [] } });
    for (const path of publicRoutes) test(path, async ({ page }, info) => checkPage(page, path, info));
});

test.describe("app pages", () => {
    for (const path of appRoutes) test(path, async ({ page }, info) => checkPage(page, path, info));
});

// The session-effort tile (Foster CR-10) only shows once a saved log is open; its picker opens on tap.
test.describe("logbook with a session open", () => {
    test("/logbook (session effort)", async ({ page }, info) => {
        // The all-off user has no history and the session-effort prompt is set to never.
        test.skip(info.project.name.endsWith("-all-off"), "needs a saved log and the RPE prompt on");
        await checkPage(page, "/logbook", info, async p => {
            await p.locator(".sidebar-card:not(.draft)").first().click();
            // The Effort tile opens a popover (wide screens) or a bottom sheet with a slider (phones).
            await p.locator(".effort-btn").click();
            await p.getByRole("dialog").waitFor();
        });
    });
});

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

// The Google Health card only shows when the instance has a Google client; the status is mocked to show it connected.
test.describe("connected apps with Google Health", () => {
    test("/profile/apps (google health)", async ({ page }, info) => {
        test.skip(info.project.name.endsWith("-all-off"), "the card is hidden with the Health data module off");
        await page.route(url => url.pathname.endsWith("/api/google-health/status"), route => route.fulfill({
            json: { available: true, connected: true, connectedAt: "2026-11-02T08:00:00Z", lastSyncedAt: "2026-12-05T04:00:00Z", webhooks: true },
        }));
        await checkPage(page, "/profile/apps", info, async p => {
            // The card waits for preferences and status to load, which can be slow under the parallel suite.
            await expect(p.getByText("Google Health", { exact: true })).toBeVisible({ timeout: 15_000 });
            await p.getByRole("button", { name: "Disconnect" }).last().click();
            await expect(p.getByRole("group", { name: "Disconnect Google Health" })).toBeVisible();
        });
    });
});
