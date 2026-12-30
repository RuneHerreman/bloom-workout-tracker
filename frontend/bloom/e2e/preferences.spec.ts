import { expect, test } from "@playwright/test";
import { checkPage } from "./helpers.ts";

test.describe("preferences", () => {
    test("/profile/preferences (one page per subject)", async ({ page }) => {
        await page.goto("/profile/preferences");
        await page.getByRole("list", { name: "Preferences" }).getByRole("link", { name: /^Food/ }).click();
        await expect(page).toHaveURL(/\/profile\/preferences\/food$/);
    });

    test("/profile/preferences/food (more than one country for the food search)", async ({ page }, info) => {
        test.skip(info.project.name.endsWith("-all-off"), "food is off");
        const saved: unknown[] = [];
        await page.route(url => url.pathname.endsWith("/api/users/me/preferences"), async (route, request) => {
            if (request.method() !== "PATCH") return route.fallback();
            const prefs = await (await page.request.get(request.url())).json();
            const { loggingAids } = request.postDataJSON();
            saved.push(loggingAids.foodCountries);
            return route.fulfill({ json: { ...prefs, loggingAids: { ...prefs.loggingAids, ...loggingAids } } });
        });
        await checkPage(page, "/profile/preferences/food", info, async p => {
            await p.locator(".ui-setting", { hasText: "Products from" }).getByRole("button").first().click();
            await p.getByRole("dialog").getByText("Germany").click();
        });
        await page.keyboard.press("Escape");
        await expect.poll(() => saved.at(-1)).toContain("en:germany");
    });
});
