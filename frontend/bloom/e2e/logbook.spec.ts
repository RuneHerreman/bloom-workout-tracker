import { expect, test } from "@playwright/test";
import { checkPage } from "./helpers.ts";
import { settle } from "./layout.ts";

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

    // On a phone the title closes to one line when it loses the focus, which moved the date away from under the press.
    test("a press right after typing a long name still lands", async ({ page }, info) => {
        test.skip(info.project.name.endsWith("-all-off"), "needs the seeded templates");
        await page.goto("/logbook");
        await settle(page);
        await page.keyboard.press("Control+k");
        await page.getByRole("button", { name: /^Push \d/ }).click();
        await page.getByRole("textbox", { name: "Workout name" }).fill("A long workout name that needs several lines on a phone");
        await page.getByRole("combobox", { name: "Workout date" }).click();
        await expect(page.locator(".ui-cal-title")).toBeVisible();
        await expect(page.locator(".title-input.held")).toHaveCount(0);
    });
});
