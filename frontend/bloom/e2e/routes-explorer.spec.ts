import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { checkPage } from "./helpers.ts";
import { settle } from "./layout.ts";
import { ACTIVITY_ID, streamsFixture } from "./activityFixture.ts";
import { countWhere, manyRoutes, overlappingRoutes, type FixtureRoute } from "./routeExplorerFixture.ts";

// The route explorer (#56). The polylines endpoint is mocked with generated routes, and map tiles are blocked so
// the page never waits for the network.
test.describe("route explorer", () => {
    const allOff = (info: TestInfo) => info.project.name.endsWith("-all-off");
    const phoneWide = (page: Page) => page.viewportSize()!.width <= 768;
    const mock = async (page: Page, routes: FixtureRoute[]) => {
        await page.route(url => url.pathname.endsWith("/api/routes/polylines"), route => route.fulfill({ json: { routes } }));
        await page.route(url => url.pathname.endsWith(`/routes/${ACTIVITY_ID}/streams`), route => route.fulfill({ json: streamsFixture() }));
        await page.route(url => url.hostname.endsWith("tile.openstreetmap.org"), route => route.abort());
    };

    test("/insights/routes (300 activities render in under 2 s)", async ({ page }, info) => {
        const routes = manyRoutes(300);
        await mock(page, routes);
        const polylineCalls: string[] = [];
        page.on("request", r => { if (r.url().includes("/routes/polylines")) polylineCalls.push(r.url()); });
        await checkPage(page, "/insights/routes", info, async p => {
            if (allOff(info)) {
                await expect(p.getByText("Route explorer is turned off")).toBeVisible();
                expect(polylineCalls, "module off: nothing is fetched").toEqual([]);
                return;
            }
            const body = p.locator(".rx-body");
            await expect(body).toHaveAttribute("data-routes", "300");
            await expect(body).toHaveAttribute("data-render-ms", /\d+/);
            expect(Number(await body.getAttribute("data-render-ms")), "canvas draw time (ms)").toBeLessThan(2000);
            await expect(p.getByRole("region", { name: "Route map" })).toBeVisible();
        });
    });

    test("/insights/routes (dark)", async ({ page }, info) => {
        test.skip(allOff(info), "the page is hidden with the module off");
        await mock(page, manyRoutes(300));
        await page.addInitScript(() => localStorage.setItem("theme", "dark"));
        await checkPage(page, "/insights/routes", info, async p => {
            await expect(p.locator("html")).toHaveClass(/dark/);
            await expect(p.locator(".rx-body")).toHaveAttribute("data-render-ms", /\d+/);
        });
    });

    test("/insights/routes (no routes)", async ({ page }, info) => {
        test.skip(allOff(info), "the page is hidden with the module off");
        await mock(page, []);
        await checkPage(page, "/insights/routes", info, async p => {
            await expect(p.getByText("No routes yet.")).toBeVisible();
        });
    });

    test("filtering on Run, 2026 updates the map and the counts", async ({ page }, info) => {
        test.skip(allOff(info), "the page is hidden with the module off");
        const routes = manyRoutes(300);
        await mock(page, routes);
        await page.goto("/insights/routes");
        await settle(page);
        await expect(page.locator(".rx-body")).toHaveAttribute("data-routes", "300");
        if (phoneWide(page)) await page.getByRole("button", { name: "Filters and areas" }).click();
        await page.getByLabel("Sport").selectOption("Run");
        await page.getByLabel("Period").selectOption("2026");
        await expect(page.locator(".rx-body")).toHaveAttribute("data-routes", String(countWhere(routes, "Run", "2026")));
        await page.getByRole("button", { name: "Reset filters" }).click();
        await expect(page.locator(".rx-body")).toHaveAttribute("data-routes", "300");
    });

    test("clicking where routes overlap lists every activity there, and one opens", async ({ page }, info) => {
        test.skip(allOff(info), "the page is hidden with the module off");
        await mock(page, overlappingRoutes());
        await page.goto("/insights/routes");
        await settle(page);
        await expect(page.locator(".rx-body")).toHaveAttribute("data-render-ms", /\d+/);
        const box = (await page.getByRole("region", { name: "Route map" }).boundingBox())!;
        await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);

        const list = page.getByRole("list", { name: "Activities at this spot" });
        await expect(list.getByRole("listitem")).toHaveCount(4);

        const first = list.getByRole("listitem").first();
        await first.getByRole("button").click();
        await expect(first.getByRole("button")).toHaveAttribute("aria-pressed", "true");

        await first.getByRole("link").click();
        await expect(page).toHaveURL(new RegExp(`/activities/${ACTIVITY_ID}\\?exercise=0$`));
        await expect(page.locator(".activity-summary")).toBeVisible();
    });

    test("filters and the activity list are reachable by keyboard", async ({ page }, info) => {
        test.skip(allOff(info) || phoneWide(page), "wide screens only: phones use the bottom sheet (next test)");
        await mock(page, manyRoutes(300));
        await page.goto("/insights/routes");
        await settle(page);
        await expect(page.locator(".rx-body")).toHaveAttribute("data-routes", "300");

        await page.getByLabel("Sport").focus();
        await page.keyboard.type("Ride");           // type-ahead on the focused select
        await expect(page.locator(".rx-body")).not.toHaveAttribute("data-routes", "300");

        const item = page.locator(".rx-item-main").first();
        await item.focus();
        await page.keyboard.press("Enter");
        await expect(item).toHaveAttribute("aria-pressed", "true");
        await page.keyboard.press("Tab");
        await expect(page.locator(".rx-item-open").first()).toBeFocused();
    });

    test("on a phone the filters are a bottom sheet and the map keeps its room", async ({ page }, info) => {
        test.skip(allOff(info) || !phoneWide(page), "phones and narrow tablets only");
        const routes = manyRoutes(300);
        await mock(page, routes);
        await page.goto("/insights/routes");
        await settle(page);
        await expect(page.locator(".rx-body")).toHaveAttribute("data-routes", "300");
        const map = (await page.getByRole("region", { name: "Route map" }).boundingBox())!;
        expect(map.height, "map height").toBeGreaterThan(page.viewportSize()!.height * 0.45);
        expect(map.width, "map width").toBeGreaterThan(page.viewportSize()!.width * 0.95);

        await page.getByRole("button", { name: "Filters and areas" }).click();
        const sheet = page.getByRole("dialog");
        await expect(sheet).toBeVisible();
        await sheet.getByLabel("Sport").selectOption("Ride");
        await sheet.getByRole("button", { name: /^Show \d+ activit/ }).click();
        await expect(sheet).toHaveCount(0);
        await expect(page.locator(".rx-body")).toHaveAttribute("data-routes", String(routes.filter(r => r.sport === "Ride").length));
    });
});
