import { expect, test } from "@playwright/test";
import { checkPage } from "./helpers.ts";

// Main and helper muscles (#298): ticked main muscles are saved and listed first. The save is caught, so nothing is written.
test.describe("custom exercise main muscles", () => {
    test("/profile/training (tick main muscles in the exercise form)", async ({ page }, info) => {
        test.skip(info.project.name.includes("all-off"), "the form is the same with everything off");
        let sent: { targetMuscles: string[]; mainMuscles: string[] } | null = null;
        await page.route(url => url.pathname.endsWith("/api/exercises"), async route => {
            if (route.request().method() !== "POST") return route.continue();
            sent = route.request().postDataJSON();
            return route.fulfill({ json: { exerciseId: "00000000-0000-0000-0000-0000000002e8" } });
        });

        await checkPage(page, "/profile/training", info, async p => {
            await p.getByRole("button", { name: "New exercise" }).click();
            await p.getByPlaceholder("e.g. Weighted pistol squat").fill("E2E chest supported row");
            await p.getByRole("button", { name: "Show muscles in Back" }).click();
            await p.getByRole("checkbox", { name: "Lats" }).click();
            await p.getByRole("checkbox", { name: /^(Mid back|Rhomboids)/ }).click();
            await p.getByRole("button", { name: "Show muscles in Arms" }).click();
            await p.getByRole("checkbox", { name: "Biceps" }).click();

            // The first picked is main until you choose; two at most.
            const main = p.getByRole("group", { name: "Mainly works" });
            await expect(main.getByRole("button", { name: "Lats" })).toHaveAttribute("aria-pressed", "true");
            await main.getByRole("button", { name: "Mid back" }).click();
            await expect(main.getByRole("button", { name: "Biceps" })).toBeDisabled();
            await main.getByRole("button", { name: "Lats" }).click();
            await expect(main.getByRole("button", { name: "Lats" })).toHaveAttribute("aria-pressed", "false");

            await p.getByPlaceholder("How to do it, key cues").fill("Chest on the pad, pull.");
            await p.getByRole("button", { name: "Create exercise" }).click();
            await expect(p.getByRole("status")).toContainText("E2E chest supported row");
            await expect(p.locator(".custom-ex-list li", { hasText: "E2E chest supported row" })).toContainText("Mid back, Lats, Biceps");
        });

        expect(sent).toMatchObject({ targetMuscles: ["Mid back", "Lats", "Biceps"], mainMuscles: ["Mid back"] });
    });
});
