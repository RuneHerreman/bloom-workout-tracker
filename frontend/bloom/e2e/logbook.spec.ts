import { test } from "@playwright/test";
import { checkPage } from "./helpers.ts";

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
