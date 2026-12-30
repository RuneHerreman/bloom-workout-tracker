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
            const sheet = p.getByRole("dialog", { name: "Add sick days" });
            await expect(sheet.getByRole("checkbox", { name: "I'm still sick" })).toBeVisible();
            if (!await sheet.getByRole("checkbox", { name: "I'm still sick" }).isChecked()) await sheet.getByRole("checkbox", { name: "I'm still sick" }).check();
            await expect(sheet.getByLabel("Last sick day")).toHaveCount(0);
        });
        await page.getByRole("dialog").getByRole("button", { name: "Save" }).click();
        await expect(page.locator("#sick-days").getByText("1 day")).toBeVisible();
        expect(periods).toEqual([{ id: "p1", start: day(0), end: null }]);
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
            injuries.push(injury);
            return route.fulfill({ json: { injury } });
        });
        await checkPage(page, "/profile/body", info, async p => {
            await p.locator("#injuries").getByRole("button", { name: "Add" }).click();
            const sheet = p.getByRole("dialog", { name: "Add an injury" });
            await sheet.getByRole("button", { name: "Save" }).click();
            await expect(sheet.getByRole("alert")).toHaveText("Pick where it is.");
            const where = sheet.getByLabel("Where");
            if (await where.evaluate(el => el.tagName === "SELECT")) await where.selectOption({ label: "Shoulder" });
            else { await where.click(); await p.getByRole("option", { name: "Shoulder" }).click(); }
            await sheet.getByRole("radio", { name: "Left" }).click();
            await expect(sheet.getByRole("checkbox", { name: first.name, exact: true })).toBeChecked();
        });
        const sheet = page.getByRole("dialog", { name: "Add an injury" });
        await sheet.getByRole("checkbox", { name: second.name, exact: true }).uncheck();
        await sheet.getByRole("button", { name: "Save" }).click();
        await expect(page.locator("#injuries").getByText(/shoulder/i)).toBeVisible();
        expect(injuries).toMatchObject([{ area: "Shoulder", side: "Left", start: day(0), end: null, avoid: [first.id], fine: [second.id] }]);
    });
});
