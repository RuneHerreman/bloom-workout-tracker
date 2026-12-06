import { expect, test } from "@playwright/test";
import { checkPage } from "./helpers.ts";

// #105: on a desktop window shorter than the sidebar, the sidebar scrolls instead of cutting off its last links.
test.describe("sidebar on a short window", () => {
    test("/dashboard (short window)", async ({ page }, info) => {
        const width = info.project.use.viewport?.width ?? 0;
        test.skip(width <= 768, "the sidebar is the bottom nav at 768px and below");
        await page.setViewportSize({ width, height: 400 });
        await checkPage(page, "/dashboard", info, async p => {
            const sidebar = p.locator("aside.sidebar");
            const overflows = await sidebar.evaluate(el => el.scrollHeight > el.clientHeight);
            expect(overflows, "the sidebar should be taller than this window").toBe(true);
            await expect(sidebar).toHaveCSS("overflow-y", "auto");

            const logout = p.getByRole("button", { name: "Log out" });
            await expect(logout).not.toBeInViewport();
            await sidebar.evaluate(el => el.scrollTo({ top: el.scrollHeight }));
            await expect(logout).toBeInViewport();
            await expect(p.getByRole("link", { name: "1RM Calculator" })).toBeVisible();
        });
    });
});
