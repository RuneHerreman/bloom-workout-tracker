import { expect, test, type Page } from "@playwright/test";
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
            await expect(p.getByRole("link", { name: "Calculators" })).toBeVisible();
        });
    });
});

/** What a menu lists: each group's title (none for the first) and its pages. */
const groups = (page: Page, group: string, title: string) => page.locator(group).evaluateAll((els, sel) =>
    els.map(g => [g.querySelector(sel)?.textContent ?? "", ...[...g.querySelectorAll(".nav-item")].map(a => a.textContent!.trim())]), title);

test.describe("sidebar", () => {
    test.skip(({ viewport }) => (viewport?.width ?? 0) <= 768, "phones and upright tablets have the bottom bar");
    const narrow = (width = 0) => width <= 1024;

    test("pages in groups, and the one you're on is marked", async ({ page }, info) => {
        const allOff = info.project.name.endsWith("-all-off");
        await page.goto("/review/week");
        await expect(page.locator(".sidebar .nav-item.active")).toHaveText("Review");
        expect(await groups(page, ".sidebar .sidebar-group", "[id^=nav-]")).toEqual([
            ["", "Dashboard"],
            ["Log & plan", "Logbook", "Templates", ...(allOff ? [] : ["Food", "Races"])],
            ["Progress", "Insights", "Review", "Calculators"],
        ]);
        await page.goto("/calculators/1rm");
        await expect(page.locator(".sidebar .nav-item.active")).toHaveText("Calculators");
        await page.getByRole("link", { name: "Profile and settings" }).click();
        await expect(page).toHaveURL(/\/profile/);
    });

    test("/dashboard (folds to icons and back, and remembers it)", async ({ page }, info) => {
        const starts = narrow(info.project.use.viewport?.width);
        const sidebar = page.locator("aside.sidebar"), fold = page.getByRole("button", { name: "Collapse" }), open = page.getByRole("button", { name: "Expand the sidebar" });
        await checkPage(page, "/dashboard", info, async p => {
            // A narrow window starts folded, so the page gets the room.
            await expect(sidebar).toHaveClass(starts ? /collapsed/ : /^sidebar$/);
            if (starts) await open.click();
            await expect(p.getByRole("link", { name: "Logbook" }).first()).toBeVisible();
            await fold.click();
            await expect(sidebar).toHaveClass(/collapsed/);
            await expect(open).toBeFocused();
            // Above the rest at the bottom: next to log out it was taken for it.
            const below = (await p.locator(".sidebar").getByRole("link", { name: "Profile and settings" }).boundingBox())!, own = (await open.boundingBox())!;
            expect(own.y + own.height, "above the settings").toBeLessThanOrEqual(below.y);
            await expect(p.getByAltText("Bloom")).toHaveAttribute("src", /bloom_bullet/);
        });
        await page.reload();
        await expect(sidebar).toHaveClass(/collapsed/);
        // Icons only: each still has its name, and shows it to the mouse.
        const templates = page.locator(".sidebar").getByRole("link", { name: "Templates" });
        if (!info.project.use.hasTouch) { await templates.hover(); await expect(page.getByRole("tooltip")).toHaveText("Templates"); }
        await open.click();
        await page.reload();
        await expect(sidebar).toHaveClass(/^sidebar$/);
    });

    test("light and dark, each with its own logo", async ({ page }) => {
        await page.goto("/dashboard");
        await page.getByRole("button", { name: "Switch to dark mode" }).click();
        await expect(page.locator("html")).toHaveClass(/dark/);
        await expect(page.getByAltText("Bloom")).toHaveAttribute("src", /_dark\./);
        await page.getByRole("button", { name: "Switch to light mode" }).click();
        await expect(page.getByAltText("Bloom")).not.toHaveAttribute("src", /_dark\./);
    });
});

test.describe("the phone's More menu", () => {
    test.skip(({ viewport }) => (viewport?.width ?? 0) > 768, "wider screens have the sidebar");

    test("/review/week (the sidebar's groups without what the bar already has)", async ({ page }, info) => {
        const allOff = info.project.name.endsWith("-all-off");
        const more = page.getByRole("button", { name: "More", exact: true }), sheet = page.locator("#more-sheet");
        await checkPage(page, "/review/week", info, async () => {
            await more.click();
            await expect(sheet).toHaveClass(/open/);
            // Without Food, Insights takes its place in the bar.
            expect(await groups(page, "#more-sheet .more-group", ".more-title")).toEqual([
                ["Log & plan", "Templates", ...(allOff ? [] : ["Races"])],
                ["Progress", ...(allOff ? [] : ["Insights"]), "Review", "Calculators"],
            ]);
            await expect(sheet.locator(".nav-item.active")).toHaveText("Review");
            await expect(sheet.getByRole("button", { name: "Log out" })).toBeVisible();
        });
        await sheet.getByRole("button", { name: "Switch to dark mode" }).click();
        await expect(page.locator("html")).toHaveClass(/dark/);
        await sheet.getByRole("button", { name: "Profile and settings" }).click();
        await expect(page).toHaveURL(/\/profile/);
        await expect(sheet).not.toHaveClass(/open/);
    });
});
