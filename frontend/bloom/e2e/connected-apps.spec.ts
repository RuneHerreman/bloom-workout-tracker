import { expect, test } from "@playwright/test";
import { checkPage } from "./helpers.ts";

// The Google Health card only shows when the instance has a Google client; the status is mocked to show it connected.
test.describe("connected apps with Google Health", () => {
    test("/profile/apps (google health)", async ({ page }, info) => {
        test.skip(info.project.name.endsWith("-all-off"), "the card is hidden with the Health data module off");
        await page.route(url => url.pathname.endsWith("/api/google-health/status"), route => route.fulfill({
            json: { available: true, connected: true, connectedAt: "2026-11-02T08:00:00Z", lastSyncedAt: "2026-12-05T04:00:00Z", webhooks: true },
        }));
        await checkPage(page, "/profile/connections", info, async p => {
            // The card waits for preferences and status to load, which can be slow under the parallel suite.
            await expect(p.getByText("Google Health", { exact: true })).toBeVisible({ timeout: 15_000 });
            await p.getByRole("button", { name: "Google Health settings" }).click();
            await p.getByRole("button", { name: "Disconnect" }).click();
            await expect(p.getByRole("group", { name: "Disconnect Google Health" })).toBeVisible();
        });
    });
});

// Mocked like the one above. The first test is an instance without an app at intervals.icu, the default.
test.describe("connected apps with intervals.icu", () => {
    test("connects with an API key", async ({ page }, info) => {
        test.skip(info.project.name.endsWith("-all-off"), "the card is hidden with Cardio & routes off");
        let connected = false;
        await page.route(url => url.pathname.endsWith("/api/intervals-icu/status"), route => route.fulfill({
            json: { signInAvailable: false, apiKeyAvailable: true, connected, athleteName: null, connectedAt: null, inboxMode: "Inbox", inboxMinMinutes: 20, inboxCategories: [] },
        }));
        await page.route(url => url.pathname.endsWith("/api/intervals-icu/api-key"), route => {
            connected = route.request().postDataJSON().apiKey === "good";
            return route.fulfill(connected ? { status: 204 } : { status: 400, json: { detail: "no" } });
        });
        await checkPage(page, "/profile/connections", info, async p => {
            await p.locator(".ui-setting", { hasText: "intervals.icu" }).getByRole("button", { name: "Connect", exact: true }).click({ timeout: 15_000 });
            await expect(p.getByText("Signing in at intervals.icu isn't set up on this Bloom yet.")).toBeVisible();
            await p.getByRole("button", { name: "API key" }).click();
            // Both buttons fit on the app's own line, on a phone too.
            if (info.project.name !== "phone-small")
                expect((await p.locator(".ui-setting", { has: p.locator(".app-logo.intervals-icu") }).boundingBox())!.height).toBeLessThan(90);
            const sheet = p.getByRole("dialog", { name: "Connect intervals.icu" });
            await sheet.getByLabel("API key").fill("wrong");
            await sheet.getByRole("button", { name: "Connect", exact: true }).click();
            await expect(sheet.getByText("intervals.icu didn't accept that key.")).toBeVisible();
        });
        const sheet = page.getByRole("dialog", { name: "Connect intervals.icu" });
        await sheet.getByLabel("API key").fill("good");
        await sheet.getByRole("button", { name: "Connect", exact: true }).click();
        await page.getByRole("button", { name: "intervals.icu settings" }).click();
        await expect(page.getByRole("dialog", { name: "intervals.icu" }).getByRole("button", { name: "Sync now" })).toBeVisible();
    });

    test("/profile/apps (intervals.icu)", async ({ page }, info) => {
        test.skip(info.project.name.endsWith("-all-off"), "the card is hidden with Cardio & routes off");
        await page.route(url => url.pathname.endsWith("/api/intervals-icu/status"), route => route.fulfill({
            json: { signInAvailable: true, apiKeyAvailable: false, connected: true, athleteName: "Alex", connectedAt: "2026-12-20T08:00:00Z", inboxMode: "Inbox", inboxMinMinutes: 20, inboxCategories: [] },
        }));
        let waiting: object[] = [];
        await page.route(url => url.pathname.endsWith("/api/activity-inbox"), route => route.fulfill({ json: { items: waiting } }));
        await page.route(url => url.pathname.endsWith("/api/intervals-icu/sync"), route => {
            waiting = [{ id: "a" }, { id: "b" }];
            return route.fulfill({ json: { imported: 2 } });
        });
        await checkPage(page, "/profile/connections", info, async p => {
            await expect(p.getByText("intervals.icu", { exact: true })).toBeVisible({ timeout: 15_000 });
            await p.getByRole("button", { name: "intervals.icu settings" }).click();
            await p.getByRole("button", { name: "Sync now" }).click();
            await expect(p.getByText("2 new workouts.")).toBeVisible();
            await expect(p.getByText("2 waiting")).toBeAttached();

            // Access withdrawn at intervals.icu: the card offers to connect again.
            await p.route(url => url.pathname.endsWith("/api/intervals-icu/sync"), route => route.fulfill({ status: 409, json: { detail: "Connect it again." } }));
            await p.getByRole("button", { name: "Sync now" }).click();
            await p.keyboard.press("Escape");
            await expect(p.getByText("No longer syncing")).toBeVisible();
            await expect(p.getByRole("button", { name: "Reconnect" })).toBeVisible();
        });
    });

    test("says when planned rides can't be sent, and how to get them on a Magene", async ({ page }, info) => {
        test.skip(info.project.name.endsWith("-all-off"), "the card is hidden with Cardio & routes off");
        let publishProblem: string | null = null;
        await page.route(url => url.pathname.endsWith("/api/intervals-icu/status"), route => route.fulfill({
            json: { signInAvailable: true, apiKeyAvailable: true, connected: true, athleteName: "Alex", connectedAt: "2026-12-20T08:00:00Z", inboxMode: "Inbox", inboxMinMinutes: 20, inboxCategories: [], publishProblem },
        }));
        await page.route(url => url.pathname.endsWith("/api/intervals-icu/sync"), route => {
            publishProblem = "AccessRefused";
            return route.fulfill({ json: { imported: 0, publishProblem } });
        });
        await checkPage(page, "/profile/connections", info, async p => {
            await p.getByRole("button", { name: "intervals.icu settings" }).click({ timeout: 15_000 });
            const sheet = p.getByRole("dialog", { name: "intervals.icu" });
            await expect(sheet.getByText("On your calendar there, 2 weeks ahead")).toBeVisible();
            await sheet.getByRole("button", { name: "Sync now" }).click();
            await expect(sheet.getByText("Not sent: connect again")).toBeVisible();
            await expect(sheet.getByText("Already up to date.")).toBeHidden();
            await p.keyboard.press("Escape");
            await expect(p.getByText("Can't send planned rides")).toBeVisible();
            await expect(p.getByRole("button", { name: "Reconnect" })).toBeVisible();
        });
    });

    // Safari and Firefox on a computer get the dropdown Bloom draws itself.
    test("the longest choice stays clear of the dropdown's arrow", async ({ page }, info) => {
        test.skip(info.project.name.endsWith("-all-off"), "the card is hidden with Cardio & routes off");
        await page.addInitScript(() => localStorage.setItem("bloom.drawnSelect", "1"));
        await page.route(url => url.pathname.endsWith("/api/intervals-icu/status"), route => route.fulfill({
            json: { signInAvailable: true, apiKeyAvailable: false, connected: true, athleteName: "Alex", connectedAt: "2026-12-20T08:00:00Z", inboxMode: "Auto", inboxMinMinutes: 0, inboxCategories: [] },
        }));
        await page.goto("/profile/connections");
        await page.getByRole("button", { name: "intervals.icu settings" }).click({ timeout: 15_000 });
        const select = page.getByRole("combobox").filter({ hasText: "Log automatically" });
        await expect(select).toBeVisible();
        const { gap, arrow, cut } = await select.evaluate(box => {
            const text = box.querySelector(".ui-select-value")!;
            const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
            // The chevron is 1.25rem wide, 0.5rem from the edge.
            return { gap: box.getBoundingClientRect().right - text.getBoundingClientRect().right, arrow: 1.75 * rem, cut: text.scrollWidth > text.clientWidth };
        });
        expect(gap).toBeGreaterThanOrEqual(arrow);
        expect(cut).toBe(false);
    });
});
