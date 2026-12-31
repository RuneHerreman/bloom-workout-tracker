import { expect, test, type Page } from "@playwright/test";
import { checkPage } from "./helpers.ts";
import { API_URL } from "../playwright.config.ts";

// Sick periods (#395) and injuries (#396). The API is played by a small store in the test, so nothing is saved on the test user.
const day = (ago: number) => { const d = new Date(Date.now() - ago * 86_400_000); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

async function mockSick(page: Page, periods: { id: string; start: string; end: string | null }[] = []) {
    await page.route(url => /\/api\/sick-periods(\/|$)/.test(url.pathname), (route, request) => {
        const path = new URL(request.url()).pathname, method = request.method();
        if (method === "OPTIONS") return route.fallback();
        if (path.endsWith("/return")) return route.fulfill({ json: { program: null } });
        if (method === "GET") return route.fulfill({ json: { periods } });
        if (path.endsWith("/end")) { periods[0].end = request.postDataJSON().lastDay; return route.fulfill({ json: { period: periods[0] } }); }
        const { start, end } = request.postDataJSON();
        const period = { id: `p${periods.length + 1}`, start, end: end ?? null };
        periods.unshift(period);
        return route.fulfill({ json: { period } });
    });
    return periods;
}

test.describe("sick days", () => {
    test.beforeEach(() => test.skip(test.info().project.name.endsWith("-all-off"), "the module is off"));

    test("/profile/body (mark a period, still sick)", async ({ page }, info) => {
        const periods = await mockSick(page);
        await checkPage(page, "/profile/body", info, async p => {
            await p.locator("#sick-days").getByRole("button", { name: "Add" }).click();
            const sheet = p.getByRole("dialog", { name: "Add" });
            await expect(sheet.getByRole("radio", { name: "Sick" })).toBeChecked();
            await expect(sheet.getByRole("button", { name: "From Today" })).toBeVisible();
            await expect(sheet.getByRole("button", { name: "Until Still sick" })).toBeVisible();
        });
        await page.getByRole("dialog").getByRole("button", { name: "Save" }).click();
        await expect(page.locator("#sick-days").getByText(/^Since .* · 1 day$/)).toBeVisible();
        expect(periods).toEqual([{ id: "p1", start: day(0), end: null }]);
        // Already sick: what's left to add is an injury.
        await page.locator("#sick-days").getByRole("button", { name: "Add" }).click();
        await expect(page.getByRole("dialog", { name: "Add" }).getByRole("radio", { name: "Injury" })).toBeChecked();
    });

    test("/profile/body (better, from the row)", async ({ page }, info) => {
        const periods = await mockSick(page, [{ id: "p1", start: day(3), end: null }]);
        await checkPage(page, "/profile/body", info, async p => {
            await p.locator("#sick-days").getByRole("button", { name: "I'm better" }).click();
            await expect(p.getByRole("dialog", { name: "I'm better" }).getByRole("button", { name: /^Last sick day / })).toBeVisible();
        });
        await page.getByRole("dialog").getByRole("button", { name: "Save" }).click();
        await expect(page.locator("#sick-days").getByRole("button", { name: "I'm better" })).toHaveCount(0);
        expect(periods[0].end).toBe(day(1));
    });

    test("/profile/body (a period from today, ended today, and back to still sick)", async ({ page }) => {
        const periods = await mockSick(page);
        await page.goto("/profile/body");
        await page.locator("#sick-days").getByRole("button", { name: "Add" }).click();
        const sheet = page.getByRole("dialog", { name: "Add" });
        await sheet.getByRole("button", { name: /^Until/ }).click();
        await page.getByRole("dialog", { name: "Last sick day" }).getByRole("button", { name: "Today", exact: true }).click();
        await sheet.getByRole("button", { name: "Until Today" }).click();
        await page.getByRole("dialog", { name: "Last sick day" }).getByRole("button", { name: "Still sick" }).click();
        await sheet.getByRole("button", { name: "Until Still sick" }).click();
        await page.getByRole("dialog", { name: "Last sick day" }).getByRole("button", { name: "Today", exact: true }).click();
        await sheet.getByRole("button", { name: "Save" }).click();
        await expect(sheet).toHaveCount(0);
        expect(periods).toEqual([{ id: "p1", start: day(0), end: day(0) }]);
    });

    test("/profile/body (the last three, and all of them in a popup)", async ({ page }, info) => {
        await mockSick(page, [40, 80, 120, 160, 200].map((ago, i) => ({ id: `p${i}`, start: day(ago), end: day(ago - 2) })));
        const rows = page.locator("#sick-days").getByRole("listitem");
        await checkPage(page, "/profile/body", info, async p => {
            await expect(rows).toHaveCount(3);
            await p.getByRole("button", { name: "Show all 5" }).click();
            await expect(p.getByRole("dialog", { name: "Earlier" }).getByRole("listitem")).toHaveCount(5);
        });
        // Closing one opened from the list goes back to the list.
        await page.getByRole("dialog", { name: "Earlier" }).getByRole("button", { name: /^Sick/ }).last().click();
        await page.getByRole("dialog", { name: "Sick" }).getByRole("button", { name: "Close" }).click();
        await expect(page.getByRole("dialog", { name: "Earlier" })).toBeVisible();
        await page.getByRole("dialog", { name: "Earlier" }).getByRole("button", { name: "Close" }).click();
        await expect(page.getByRole("dialog")).toHaveCount(0);
    });

    test("/dashboard (sick now, then better)", async ({ page }, info) => {
        const periods = await mockSick(page, [{ id: "p1", start: day(3), end: null }]);
        await checkPage(page, "/dashboard", info, async p => {
            await expect(p.getByText(/^Sick since /)).toBeVisible();
            await p.getByRole("button", { name: "I'm better" }).click();
            await expect(p.getByRole("dialog", { name: "I'm better" })).toBeVisible();
        });
        await page.getByRole("dialog").getByRole("button", { name: "Save" }).click();
        await expect(page.getByText(/^Sick since /)).toHaveCount(0);
        expect(periods[0].end).toBe(day(1));
    });

    test("/insights/resting-hr (a sick period is a line above the graph)", async ({ page }, info) => {
        await mockSick(page, [{ id: "p1", start: day(12), end: day(8) }]);
        await checkPage(page, "/insights/resting-hr?range=1M", info, async p => {
            await expect(p.locator(".ui-activity.sick")).toHaveCount(1);
            // A line over the days, not a block over the graph.
            expect((await p.locator(".ui-activity.sick").boundingBox())!.height).toBeLessThan(60);
        });
    });
});

test.describe("injuries", () => {
    test("/profile/body (an injury with the exercises to avoid)", async ({ page }, info) => {
        test.skip(info.project.name.endsWith("-all-off"), "the module is off");
        const [first, second] = ((await (await page.request.get(`${API_URL}/api/exercises`)).json()) as { id: string; name: string; type: string }[]).filter(e => e.type === "Strength");
        const injuries: object[] = [];
        await page.route(url => /\/api\/injuries(\/|$)/.test(url.pathname), (route, request) => {
            if (request.method() === "OPTIONS") return route.fallback();
            if (request.url().includes("/suggestions")) return route.fulfill({ json: { exerciseIds: [first.id, second.id] } });
            if (request.method() === "GET") return route.fulfill({ json: { injuries } });
            const injury = { id: "i1", notAsSwap: [], ...request.postDataJSON() };
            injuries.splice(0, 1, injury);
            return route.fulfill({ json: { injury } });
        });
        await checkPage(page, "/profile/body", info, async p => {
            await p.locator("#sick-days").getByRole("button", { name: "Add" }).click();
            const sheet = p.getByRole("dialog", { name: "Add", exact: true });
            await sheet.getByRole("radio", { name: "Injury" }).click();
            await sheet.getByRole("button", { name: "Save" }).click();
            await expect(sheet.getByRole("alert")).toHaveText("Pick where it is.");
            await sheet.getByRole("button", { name: "Shoulder" }).click();
            await sheet.getByRole("radio", { name: "Left" }).click();
            await sheet.getByRole("button", { name: "Exercises to avoid 2 of 2" }).click();
            await expect(p.getByRole("dialog", { name: "Exercises to avoid" }).getByRole("checkbox", { name: first.name, exact: true })).toBeChecked();
        });
        const list = page.getByRole("dialog", { name: "Exercises to avoid" });
        await list.getByRole("checkbox", { name: second.name, exact: true }).uncheck();
        await list.getByRole("button", { name: "Close" }).click();
        const sheet = page.getByRole("dialog", { name: "Add", exact: true });
        await expect(sheet.getByRole("button", { name: "Exercises to avoid 1 of 2" })).toBeVisible();
        await sheet.getByRole("button", { name: "Save" }).click();
        const card = page.locator("#sick-days");
        await expect(card.getByText(/shoulder/i)).toBeVisible();
        await expect(card.getByText(/ · 1 exercise to avoid$/)).toBeVisible();
        expect(injuries).toMatchObject([{ area: "Shoulder", side: "Left", start: day(0), end: null, avoid: [first.id], fine: [second.id] }]);

        // Healed keeps the list as it was.
        await card.getByRole("button", { name: "It's healed" }).click();
        await page.getByRole("dialog").getByRole("button", { name: "Save" }).click();
        await expect(card.getByRole("button", { name: "It's healed" })).toHaveCount(0);
        expect(injuries).toMatchObject([{ area: "Shoulder", side: "Left", start: day(0), end: day(0), avoid: [first.id], fine: [second.id] }]);
    });
});
