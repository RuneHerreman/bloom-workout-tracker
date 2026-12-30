import { expect, test, type Page } from "@playwright/test";
import { checkPage } from "./helpers.ts";

const rootSize = (page: Page) => page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize));

test.describe("display size", () => {
    test("/profile/preferences/general (display size: picked from the screen, changed, and kept)", async ({ page }, info) => {
        await checkPage(page, "/profile/preferences/general", info, async p => {
            expect(await rootSize(p)).toBeCloseTo(info.project.name === "wide" ? 17.6 : 16, 1);
            const size = p.locator(".ui-setting", { hasText: "Display size" }).locator("select");
            await size.selectOption("90");
            expect(await rootSize(p)).toBeCloseTo(14.4, 1);
            await p.reload();
            await expect(size).toHaveValue("90");
            expect(await rootSize(p)).toBeCloseTo(14.4, 1);
            await size.selectOption("100");
        });
    });
});
