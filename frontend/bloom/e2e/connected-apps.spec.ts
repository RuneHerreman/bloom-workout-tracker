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
            await p.getByRole("button", { name: "Disconnect" }).last().click();
            await expect(p.getByRole("group", { name: "Disconnect Google Health" })).toBeVisible();
        });
    });
});
