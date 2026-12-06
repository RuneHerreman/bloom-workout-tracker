import { expect, test } from "@playwright/test";
import { checkPage } from "./helpers.ts";
import { API_URL } from "../playwright.config.ts";

// Quick-log: one line of notation, previewed, then added as an exercise with its sets.
test.describe("quick-log", () => {
    test("/logbook (type 'bench 3x8 80', see the preview, add it)", async ({ page }, info) => {
        const res = await page.request.get(`${API_URL}/api/exercises`);
        const bench = ((await res.json()) as { id: string; name: string }[]).find(e => e.name === "Bench Press");
        expect(bench, "seeded Bench Press").toBeTruthy();
        await page.route(url => url.pathname.endsWith("/api/logs"), async route => {
            if (route.request().method() !== "GET") return route.continue();
            const list = (await (await route.fetch()).json()) as unknown[];
            return route.fulfill({ json: [{
                id: "00000000-0000-0000-0000-0000000000c1", userId: "00000000-0000-0000-0000-000000000001", name: "E2E quick-log",
                loggedAt: new Date(Date.now() + 3_600_000).toISOString(), note: null, sessionRpe: null, exercises: [],
            }, ...list] });
        });
        await checkPage(page, "/logbook", info, async p => {
            await p.locator(".sidebar-card", { hasText: "E2E quick-log" }).click();
            const field = p.getByRole("textbox", { name: "Quick-log" });
            if (info.project.name.endsWith("-all-off")) {
                // Switched off: hidden, nothing to type into.
                await expect(field).toHaveCount(0);
                return;
            }
            await field.fill("bench 3x8 80");
            const preview = p.locator(".quicklog-preview");
            await expect(preview.locator(".quicklog-exercise")).toHaveText("Bench Press");
            await expect(preview.locator(".quicklog-sets li")).toHaveText("3 sets: 8 reps × 80 kg");

            // Text it cannot read is pointed at, and nothing is added.
            await field.fill("bench 3x8 80 banana");
            await field.press("Enter");
            await expect(p.locator(".quicklog-unknown")).toHaveText("banana");
            await expect(p.locator(".exercise-card")).toHaveCount(0);

            // Fixed: Enter adds the exercise with 3 sets of 8 x 80 and clears the field.
            await field.fill("bench 3x8 80");
            await field.press("Enter");
            await expect(p.locator(".exercise-card")).toHaveCount(1);
            await expect(p.locator(".exercise-card .set-row")).toHaveCount(3);
            await expect(field).toHaveValue("");
        });
    });
});
