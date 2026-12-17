import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { checkPage } from "./helpers.ts";
import { settle } from "./layout.ts";
import { encodePolyline } from "./routeExplorerFixture.ts";
import { ACTIVITY_ID, bestEffortsFixture, streamsFixture } from "./activityFixture.ts";

// The activity page: summary, map, synced charts, splits. The API is mocked with a synthetic run, and the
// map tiles are blocked so the page never waits for the network.
test.describe("activity page", () => {
    const path = `/activities/${ACTIVITY_ID}`;
    const mock = async (page: Page, hr = true, zones = false) => {
        await page.route(url => url.pathname.endsWith(`/routes/${ACTIVITY_ID}/streams`), route => route.fulfill({ json: streamsFixture({ hr, zones }) }));
        await page.route(url => url.pathname.endsWith(`/routes/${ACTIVITY_ID}/best-efforts`), route => route.fulfill({ json: bestEffortsFixture() }));
        await page.route(url => url.hostname.endsWith("openfreemap.org"), route => route.abort());
    };
    const allOff = (info: TestInfo) => info.project.name.endsWith("-all-off");

    test("/activities/:id (summary, map, charts, splits)", async ({ page }, info) => {
        await mock(page);
        await checkPage(page, path, info, async p => {
            if (allOff(info)) {
                await expect(p.getByText("Cardio & routes is turned off")).toBeVisible();
                await expect(p.locator(".activity-chart")).toHaveCount(0);
                return;
            }
            await expect(p.locator(".activity-summary")).toBeVisible();
            await expect(p.getByTestId("activity-map")).toBeVisible();
            await expect(p.locator(".activity-chart")).toHaveCount(4);   // pace, HR, elevation, cadence
            await expect(p.locator(".activity-table-scroll")).toBeVisible();
            await expect(p.locator(".activity-splits tbody tr")).toHaveCount(6);   // 5 km + a partial one
            await expect(p.getByRole("radio", { name: "Time" })).toBeVisible();
            // No zones set: a prompt that links to the profile, no table.
            await expect(p.getByTestId("zones-prompt").getByRole("link", { name: "Set up heart-rate zones" })).toHaveAttribute("href", "/profile/body#zones");
            await expect(p.getByTestId("zones")).toHaveCount(0);
        });
    });

    test("/activities/:id (heart-rate zones)", async ({ page }, info) => {
        test.skip(allOff(info), "the page is hidden with the module off");
        await mock(page, true, true);
        await checkPage(page, path, info, async p => {
            await expect(p.getByTestId("zones")).toBeVisible();
            await expect(p.locator('[data-testid^="zone-row-"]')).toHaveCount(5);
            // 180 + 520 + 480 + 300 + 140 s = the 27:00 of moving time; 11 + 32 + 30 + 18 + 9 = 100 %.
            await expect(p.getByTestId("zone-row-2")).toContainText("8:40");
            await expect(p.getByTestId("zone-row-2")).toContainText("32%");
            await expect(p.getByTestId("zone-row-5")).toContainText("≥ 172");
            await expect(p.getByRole("row", { name: /Moving time/ })).toContainText("27:00");
            await expect(p.getByTestId("zones-prompt")).toHaveCount(0);
            // The zones also colour the heart-rate trace (not the pace one).
            await expect(p.locator('[data-chart="hr"] linearGradient stop')).not.toHaveCount(0);
            await expect(p.locator('[data-chart="pace"] linearGradient')).toHaveCount(0);
        });
    });

    test("/activities/:id (heart-rate zones, dark)", async ({ page }, info) => {
        test.skip(allOff(info), "the page is hidden with the module off");
        await mock(page, true, true);
        await page.addInitScript(() => localStorage.setItem("theme", "dark"));
        await checkPage(page, path, info, async p => {
            await expect(p.locator("html")).toHaveClass(/dark/);
            await expect(p.getByTestId("zones")).toBeVisible();
        });
    });

    test("/activities/:id (dark)", async ({ page }, info) => {
        test.skip(allOff(info), "the page is hidden with the module off");
        await mock(page);
        await page.addInitScript(() => localStorage.setItem("theme", "dark"));
        await checkPage(page, path, info, async p => {
            await expect(p.locator("html")).toHaveClass(/dark/);
            await expect(p.locator(".activity-chart")).toHaveCount(4);
        });
    });

    test("/activities/:id (no heart rate)", async ({ page }, info) => {
        test.skip(allOff(info), "the page is hidden with the module off");
        await mock(page, false);
        await checkPage(page, path, info, async p => {
            await expect(p.locator(".activity-chart")).toHaveCount(3);
            await expect(p.locator('[data-chart="hr"]')).toHaveCount(0);
            await expect(p.getByText("Avg HR")).toHaveCount(0);
            await expect(p.getByRole("columnheader", { name: "HR" })).toHaveCount(0);
            // Nothing to count without a heart rate: no zones section either.
            await expect(p.getByRole("heading", { name: "Heart-rate zones" })).toHaveCount(0);
        });
    });

    test("route colouring: the picker, the legend, and metrics without data are left out", async ({ page }, info) => {
        test.skip(allOff(info), "the page is hidden with the module off");
        await mock(page);
        await page.goto(path);
        await settle(page);
        const picker = page.getByRole("radiogroup", { name: "Colour the route by" });
        await expect(picker.getByRole("radio", { name: "Pace" })).toHaveAttribute("aria-checked", "true");
        await expect(picker.getByRole("radio", { name: "Power" })).toHaveCount(0);
        await expect(picker.getByRole("radio", { name: "Heart rate" })).toBeEnabled();
        await picker.getByRole("radio", { name: "Heart rate" }).click();
        const legend = page.getByTestId("route-legend");
        await expect(legend).toContainText("Heart rate (bpm)");
        await expect(legend.locator(".route-legend-end")).toHaveCount(2);   // no zones set: a range
        await page.getByTestId("activity-map").scrollIntoViewIfNeeded();
        expect(await page.locator(".activity-route-map path.leaflet-interactive, .activity-route-map svg path").count()).toBeGreaterThan(1);
    });

    test("route colouring: heart rate uses the zone colours and bands when zones are set", async ({ page }, info) => {
        test.skip(allOff(info), "the page is hidden with the module off");
        await mock(page, true, true);
        await page.goto(path);
        await settle(page);
        await page.getByRole("radiogroup", { name: "Colour the route by" }).getByRole("radio", { name: "Heart rate" }).click();
        const legend = page.getByTestId("route-legend");
        await expect(legend.locator(".route-legend-swatch")).toHaveCount(5);
        await expect(legend).toContainText("Maximum");
    });

    test("route colouring: no heart rate disables that option", async ({ page }, info) => {
        test.skip(allOff(info), "the page is hidden with the module off");
        await mock(page, false);
        await page.goto(path);
        await settle(page);
        await expect(page.getByRole("radiogroup", { name: "Colour the route by" }).getByRole("radio", { name: "Heart rate" })).toHaveCount(0);
    });

    test("hovering a chart moves the cursor on every chart and the map", async ({ page }, info) => {
        test.skip(allOff(info), "the page is hidden with the module off");
        await mock(page);
        await page.goto(path);
        await settle(page);
        await expect(page.locator(".activity-cursor")).toHaveCount(0);

        const surface = page.locator('[data-chart="hr"] .activity-chart-surface');
        await surface.scrollIntoViewIfNeeded();
        const box = (await surface.boundingBox())!;
        await page.mouse.move(box.x + box.width * 0.6, box.y + 30);

        await expect(page.locator(".activity-cursor")).toHaveCount(4);
        await expect(page.locator(".activity-map-cursor")).toHaveCount(1);
        const xs = await page.locator(".activity-cursor").evaluateAll(els => els.map(e => Number(e.getAttribute("data-x"))));
        expect(new Set(xs).size, "every chart draws its cursor at the same x").toBe(1);
        await expect(page.getByTestId("hr-value")).toContainText("bpm");
        await expect(page.getByTestId("cadence-value")).toContainText("rpm");

        // The chart is also reachable by keyboard.
        await page.mouse.move(0, 0);
        await expect(page.locator(".activity-cursor")).toHaveCount(0);
        await page.locator('[data-chart="pace"] .activity-chart-frame').focus();
        await page.keyboard.press("ArrowRight");
        await expect(page.locator(".activity-cursor")).toHaveCount(4);
    });

    test("the map cursor's tooltip passes axe while the cursor is left on the map", async ({ page }, info) => {
        test.skip(allOff(info), "the page is hidden with the module off");
        await mock(page);
        // checkPage ends with the axe run; the hover is left where it is, so the cursor and its tooltip are on the map.
        await checkPage(page, path, info, async p => {
            const surface = p.locator('[data-chart="hr"] .activity-chart-surface');
            await surface.scrollIntoViewIfNeeded();
            const box = (await surface.boundingBox())!;
            await p.mouse.move(box.x + box.width * 0.5, box.y + 30);
            await expect(p.locator(".route-tooltip")).toHaveCount(1);
            await expect(p.locator(".route-tooltip")).toHaveAttribute("aria-hidden", "true");
        });
    });

    test("the distance / time toggle re-draws the shared axis", async ({ page }, info) => {
        test.skip(allOff(info), "the page is hidden with the module off");
        await mock(page);
        await page.goto(path);
        await settle(page);
        await expect(page.getByRole("radio", { name: "Distance" })).toHaveAttribute("aria-checked", "true");
        await page.getByRole("radio", { name: "Time" }).click();
        await expect(page.getByRole("radio", { name: "Time" })).toHaveAttribute("aria-checked", "true");
        await expect(page.locator('[data-chart="cadence"] .activity-tick').last()).toContainText(":");
    });

    test("a workout without a route says so", async ({ page }, info) => {
        test.skip(allOff(info), "the page is hidden with the module off");
        await page.goto("/activities/00000000-0000-4000-8000-000000000001");
        await settle(page);
        await expect(page.getByText("This workout has no route to analyse.")).toBeVisible();
    });

    // Best efforts and PRs (#52)
    const prCelebrationsOff = (page: Page) => page.route(url => url.pathname.endsWith("/api/users/me/preferences"), async route => {
        if (route.request().method() !== "GET") return route.continue();
        const body = await (await route.fetch()).json();
        await route.fulfill({ json: { ...body, feedback: { ...body.feedback, prCelebrations: false } } });
    });

    test("/activities/:id (best efforts with a PR badge)", async ({ page }, info) => {
        test.skip(allOff(info), "the page is hidden with the module off");
        await mock(page);
        await checkPage(page, path, info, async p => {
            await expect(p.getByRole("heading", { name: "Best efforts" })).toBeVisible();
            await expect(p.locator('[data-testid^="best-effort-"]')).toHaveCount(3);
            await expect(p.getByTestId("best-effort-5k")).toContainText("26:25");
            await expect(p.getByTestId("best-effort-5k").getByTestId("pr-badge")).toBeVisible();
            await expect(p.getByTestId("best-effort-1k").getByTestId("pr-badge")).toHaveCount(0);
            await expect(p.getByTestId("activity-prs")).toContainText("5 km");
        });
    });

    test("/activities/:id (best efforts, dark)", async ({ page }, info) => {
        test.skip(allOff(info), "the page is hidden with the module off");
        await mock(page);
        await page.addInitScript(() => localStorage.setItem("theme", "dark"));
        await checkPage(page, path, info, async p => {
            await expect(p.locator("html")).toHaveClass(/dark/);
            await expect(p.getByTestId("best-efforts")).toBeVisible();
            await expect(p.getByTestId("pr-badge").first()).toBeVisible();
        });
    });

    test("Show selects a best effort's stretch on the charts and map, and again clears it", async ({ page }, info) => {
        test.skip(allOff(info), "the page is hidden with the module off");
        await mock(page);
        await page.goto(path);
        await settle(page);
        const row = page.getByTestId("best-effort-1k");
        await row.scrollIntoViewIfNeeded();
        await row.getByRole("button", { name: "Show 1 km on the charts" }).click();
        await expect(row.getByRole("button")).toHaveAttribute("aria-pressed", "true");
        await expect(page.locator(".activity-selection")).toHaveCount(4);
        await expect(page.locator(".activity-map-selection")).toHaveCount(1);
        const km = Number((await page.getByTestId("selection-stats").locator(".ui-stat", { hasText: "Distance" }).locator("dd").innerText()).replace(/[^\d.]/g, ""));
        expect(km).toBeGreaterThan(0.9);
        expect(km).toBeLessThan(1.1);

        await row.scrollIntoViewIfNeeded();
        await row.getByRole("button").click();
        await expect(page.locator(".activity-selection")).toHaveCount(0);
        await expect(page.getByTestId("selection-stats")).toHaveCount(0);
    });

    test("the PR badges are hidden when PR celebrations are off, the efforts stay", async ({ page }, info) => {
        test.skip(allOff(info), "the page is hidden with the module off");
        await mock(page);
        await prCelebrationsOff(page);
        await page.goto(path);
        await settle(page);
        await expect(page.getByTestId("best-effort-5k")).toBeVisible();
        await expect(page.getByTestId("pr-badge")).toHaveCount(0);
        await expect(page.getByTestId("activity-prs")).toHaveCount(0);
    });

    test("an activity without best efforts has no such section", async ({ page }, info) => {
        test.skip(allOff(info), "the page is hidden with the module off");
        await mock(page);
        await page.route(url => url.pathname.endsWith(`/routes/${ACTIVITY_ID}/best-efforts`), route => route.fulfill({ json: { workoutId: ACTIVITY_ID, efforts: [] } }));
        await page.goto(path);
        await settle(page);
        await expect(page.getByRole("heading", { name: "Splits" })).toBeVisible();
        await expect(page.getByRole("heading", { name: "Best efforts" })).toHaveCount(0);
    });

    // Range selection (#50)
    const dragOnPace = async (page: Page, from = 0.25, to = 0.6) => {
        const surface = page.locator('[data-chart="pace"] .activity-chart-surface');
        await surface.scrollIntoViewIfNeeded();
        const box = (await surface.boundingBox())!;
        await page.mouse.move(box.x + box.width * from, box.y + 30);
        await page.mouse.down();
        await page.mouse.move(box.x + box.width * ((from + to) / 2), box.y + 30, { steps: 4 });
        await page.mouse.move(box.x + box.width * to, box.y + 30, { steps: 4 });
        await page.mouse.up();
        await page.mouse.move(0, 0);   // off the chart: no hover cursor (and no map tooltip) left behind
    };

    test("dragging across a chart selects a stretch: shaded on every chart, on the map, with its stats", async ({ page }, info) => {
        test.skip(allOff(info), "the page is hidden with the module off");
        await mock(page);
        await page.goto(path);
        await settle(page);
        await expect(page.getByTestId("selection-stats")).toHaveCount(0);

        await dragOnPace(page);
        await expect(page.locator(".activity-selection")).toHaveCount(4);
        await expect(page.locator(".activity-map-selection")).toHaveCount(1);
        const card = page.getByTestId("selection-stats");
        await expect(card).toBeVisible();
        for (const label of ["Distance", "Time", "Avg pace", "Avg HR", "Elev gain", "Elev loss"]) {
            await expect(card.getByText(label, { exact: true })).toBeVisible();
        }
        // About a third of the 5.2 km run.
        const km = Number((await card.locator(".ui-stat", { hasText: "Distance" }).locator("dd").innerText()).replace(/[^\d.]/g, ""));
        expect(km).toBeGreaterThan(1.2);
        expect(km).toBeLessThan(2.4);

        // A plain click on a chart doesn't replace the selection.
        const surface = page.locator('[data-chart="hr"] .activity-chart-surface');
        await surface.evaluate(el => el.scrollIntoView({ block: "center" }));
        const box = (await surface.boundingBox())!;
        await page.mouse.click(box.x + box.width * 0.9, box.y + 30);
        await expect(page.locator(".activity-selection")).toHaveCount(4);

        await card.evaluate(el => el.scrollIntoView({ block: "center" }));   // clear of the bottom tab bar
        await card.getByRole("button", { name: "Clear" }).click();
        await expect(page.getByTestId("selection-stats")).toHaveCount(0);
        await expect(page.locator(".activity-selection")).toHaveCount(0);
        await expect(page.locator(".activity-map-selection")).toHaveCount(0);
    });

    test("Escape clears the selection", async ({ page }, info) => {
        test.skip(allOff(info), "the page is hidden with the module off");
        await mock(page);
        await page.goto(path);
        await settle(page);
        await dragOnPace(page);
        await expect(page.getByTestId("selection-stats")).toBeVisible();
        await page.keyboard.press("Escape");
        await expect(page.getByTestId("selection-stats")).toHaveCount(0);
        await expect(page.locator(".activity-selection")).toHaveCount(0);
    });

    test("clicking a split selects that km; clicking it again clears it", async ({ page }, info) => {
        test.skip(allOff(info), "the page is hidden with the module off");
        await mock(page);
        await page.goto(path);
        await settle(page);
        const row = page.locator(".activity-splits tbody tr").nth(2);
        await row.scrollIntoViewIfNeeded();
        await row.locator("td").first().click();
        await expect(row).toHaveClass(/is-selected/);
        await expect(page.locator(".activity-selection")).toHaveCount(4);
        await expect(page.locator(".activity-map-selection")).toHaveCount(1);
        const card = page.getByTestId("selection-stats");
        await expect(card).toBeVisible();
        await expect(card).toContainText(/(1\.9\d|2\.0\d) – (2\.9\d|3\.0\d) km/);
        await expect(card.locator(".ui-stat", { hasText: "Distance" })).toContainText(/0\.9\d|1\.0\d/);
        await row.locator("td").first().click();
        await expect(page.getByTestId("selection-stats")).toHaveCount(0);
    });

    test("a split is selected from the keyboard (Tab, Enter, Space)", async ({ page }, info) => {
        test.skip(allOff(info), "the page is hidden with the module off");
        await mock(page);
        await page.goto(path);
        await settle(page);
        const first = page.getByRole("button", { name: "Select split 1" });
        const second = page.getByRole("button", { name: "Select split 2" });
        await first.focus();
        await page.keyboard.press("Enter");
        await expect(first).toHaveAttribute("aria-pressed", "true");
        await expect(page.getByTestId("selection-stats")).toContainText(/0\.00 – (0\.9\d|1\.0\d) km/);
        await page.keyboard.press("Tab");   // Tab only reaches the next split because every row has a button
        await expect(second).toBeFocused();
        await page.keyboard.press("Space");
        await expect(second).toHaveAttribute("aria-pressed", "true");
        await expect(first).toHaveAttribute("aria-pressed", "false");
        await expect(page.getByTestId("selection-stats")).toContainText(/(0\.9\d|1\.0\d) – (1\.9\d|2\.0\d) km/);
    });

    test("touch: a long press then drag selects and holds the page still; a quick swipe doesn't select", async ({ page }, info) => {
        test.skip(allOff(info), "the page is hidden with the module off");
        await mock(page);
        await page.goto(path);
        await settle(page);
        const surface = page.locator('[data-chart="pace"] .activity-chart-surface');
        await surface.scrollIntoViewIfNeeded();

        // Pointer events with pointerType "touch", the way a finger produces them; `touchmove` must be
        // cancelled once the long press has fired (that is what stops the page scrolling) and not before.
        // Fixed viewport coordinates: the cursor readout above the charts changes height and moves them.
        const box = (await surface.boundingBox())!;
        const touch = (type: string, f: number, dy = 0) => surface.evaluate((el, [t, x, y]) => {
            el.dispatchEvent(new PointerEvent(t as string, { pointerType: "touch", pointerId: 7, isPrimary: true, bubbles: true, clientX: x as number, clientY: y as number }));
        }, [type, box.x + box.width * f, box.y + 30 + dy] as const);
        const moveCancelled = () => surface.evaluate(el => {
            const e = new TouchEvent("touchmove", { cancelable: true, bubbles: true });
            el.dispatchEvent(e);
            return e.defaultPrevented;
        });

        // Swipe: moves far before the long-press time has passed.
        await touch("pointerdown", 0.25);
        await touch("pointermove", 0.25, 40);
        await page.waitForTimeout(500);
        await touch("pointermove", 0.6, 40);
        expect(await moveCancelled()).toBe(false);
        await touch("pointerup", 0.6, 40);
        await expect(page.locator(".activity-selection")).toHaveCount(0);

        // Long press, then drag.
        await touch("pointerdown", 0.25);
        await page.waitForTimeout(500);
        expect(await moveCancelled()).toBe(true);
        await touch("pointermove", 0.4);
        await touch("pointermove", 0.6);
        await touch("pointerup", 0.6);
        await expect(page.locator(".activity-selection")).toHaveCount(4);
        await expect(page.getByTestId("selection-stats")).toBeVisible();
        expect(await moveCancelled(), "released: scrolling works again").toBe(false);
    });

    test("/activities/:id (a selection, dark)", async ({ page }, info) => {
        test.skip(allOff(info), "the page is hidden with the module off");
        await mock(page, true, true);
        await page.addInitScript(() => localStorage.setItem("theme", "dark"));
        await checkPage(page, path, info, async p => {
            await expect(p.locator("html")).toHaveClass(/dark/);
            await dragOnPace(p);
            await expect(p.getByTestId("selection-stats")).toBeVisible();
            for (const [name, section] of [["selection-route", "map"], ["selection-analysis", "charts"]] as const) {
                const el = p.locator(`section[aria-labelledby="activity-${section}"]`);
                await el.scrollIntoViewIfNeeded();
                await info.attach(name, { body: await p.screenshot(), contentType: "image/png" });
            }
            await p.locator(".activity-splits tbody tr").nth(1).locator("td").first().click();
            await expect(p.locator(".activity-splits tbody tr.is-selected")).toHaveCount(1);
            await p.mouse.move(0, 0);   // no hover cursor: its map tooltip has no accessible name (axe aria-tooltip-name, from #49)
        });
    });

    test("/activities/:id/compare (suggestions, then both runs)", async ({ page }, info) => {
        test.skip(allOff(info), "the page is hidden with the module off");
        const earlier = "22222222-3333-4444-8555-666666666666";
        const mine = streamsFixture();
        const polyline = encodePolyline(mine.lat.map((la, i) => [la, mine.lon[i]] as const));
        const line = (workoutId: string, startedAt: string) => ({ workoutId, exerciseOrder: 0, startedAt, sport: "run", distanceM: 5200, polyline });
        await mock(page);
        await page.route(url => url.pathname.endsWith("/routes/polylines"), route => route.fulfill({
            json: { routes: [line(ACTIVITY_ID, mine.startedAt), line(earlier, "2026-11-14T08:30:00Z")] },
        }));
        await page.route(url => url.pathname.endsWith(`/routes/${earlier}/streams`), route => route.fulfill({
            json: { ...mine, workoutId: earlier, startedAt: "2026-11-14T08:30:00Z", timeS: mine.timeS.map(s => s * 1.1) },
        }));
        await checkPage(page, `${path}/compare`, info, async p => {
            await p.getByRole("button", { name: /14 Nov 2026/ }).click();
            await expect(p.getByTestId("compare-map")).toBeVisible();
            await expect(p.locator(".activity-chart")).toHaveCount(3);   // pace, HR, time gap
            await expect(p.locator('[data-chart="hr"] .activity-line-other')).toHaveCount(1);
            // 10 % slower over 27:30: this run finishes 2:45 ahead.
            await expect(p.getByTestId("gap-value")).toContainText("+2:45");
            await p.getByRole("group", { name: /Time gap/ }).press("End");
            await expect(p.locator(".activity-map-cursor, .activity-map-ghost")).toHaveCount(2);
        });
    });
});
