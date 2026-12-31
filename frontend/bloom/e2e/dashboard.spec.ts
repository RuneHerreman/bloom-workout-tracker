import { expect, test, type Page } from "@playwright/test";
import { checkPage } from "./helpers.ts";

interface Dashboard { hiddenCards: string[]; pinnedCards: string[]; cardOrder: string[] }

/** Starts from a dashboard nobody changed and keeps what's saved in the test, as other tests use this user at the same time. */
async function ownDashboard(page: Page) {
    const saved: Dashboard = { hiddenCards: ["KeyLifts", "TrainingFocus"], pinnedCards: [], cardOrder: [] };
    let prefs: { dashboard: object } | undefined;
    await page.route(url => url.pathname.endsWith("/api/users/me/preferences"), async (route, request) => {
        if (request.method() === "PATCH") Object.assign(saved, request.postDataJSON().dashboard);
        prefs ??= await (await page.request.get(request.url(), { headers: await request.allHeaders() })).json();
        return route.fulfill({ json: { ...prefs, dashboard: { ...prefs!.dashboard, ...saved } } });
    });
    return saved;
}

const cards = (page: Page, section: string) => page.getByRole("region", { name: section, exact: true }).locator("[data-slide]")
    .evaluateAll(all => all.map(c => (c as HTMLElement).dataset.slide));
const edit = async (page: Page) => {
    await page.getByRole("button", { name: "Edit dashboard" }).click();
    await expect(page.getByRole("heading", { name: "Edit dashboard" })).toBeVisible();
};

test.describe("editing the dashboard", () => {
    test("/dashboard (editing: pin, hide, bring back)", async ({ page }, info) => {
        test.skip(info.project.name.endsWith("-all-off"), "checked below");
        const saved = await ownDashboard(page);
        await checkPage(page, "/dashboard", info, async p => {
            await edit(p);
            await p.getByRole("button", { name: "Pin Workouts to the top" }).click();
            await expect(p.getByRole("button", { name: "Unpin Workouts" })).toBeFocused();
            expect(await cards(p, "Pinned")).toEqual(["Workouts"]);
            await p.getByRole("button", { name: "Hide Volume" }).click();
            await expect(p.getByRole("group", { name: "Hidden cards" }).getByRole("button", { name: "Volume" })).toBeVisible();
        });
        await expect.poll(() => saved.hiddenCards).toContain("Volume");
        await page.getByRole("group", { name: "Hidden cards" }).getByRole("button", { name: "Volume" }).click();
        await page.getByRole("button", { name: "Done" }).click();
        await expect(page.getByRole("region", { name: "Pinned", exact: true }).getByText("Workouts")).toBeVisible();
        await expect.poll(() => saved).toMatchObject({ hiddenCards: ["KeyLifts", "TrainingFocus"], pinnedCards: ["Workouts"] });
    });

    test("/dashboard (editing: drag a card, or use the arrow keys)", async ({ page }, info) => {
        test.skip(info.project.name.endsWith("-all-off"), "checked below");
        const saved = await ownDashboard(page);
        await page.goto("/dashboard");
        await edit(page);
        const before = await cards(page, "Training");
        const at = before.indexOf("Workouts");
        const from = page.locator('[data-slide="Workouts"]'), to = page.locator('[data-slide="Volume"]');
        await from.evaluate(el => el.scrollIntoView({ block: "center" }));
        const a = (await from.boundingBox())!, b = (await to.boundingBox())!;
        await page.mouse.move(a.x + 40, a.y + a.height / 2);
        await page.mouse.down();
        await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 12 });
        await page.mouse.up();
        const after = [...before];
        after.splice(at, 2, "Volume", "Workouts");
        await expect.poll(() => cards(page, "Training")).toEqual(after);
        await expect.poll(() => saved.cardOrder.indexOf("Workouts") - saved.cardOrder.indexOf("Volume")).toBe(1);

        await page.getByRole("button", { name: /^Move Workouts,/ }).focus();
        await page.keyboard.press("ArrowLeft");
        await expect.poll(() => cards(page, "Training")).toEqual(before);
        await expect(page.getByRole("button", { name: /^Move Workouts,/ })).toBeFocused();
    });

    test("/dashboard (editing: the rings)", async ({ page }, info) => {
        await ownDashboard(page);
        await checkPage(page, "/dashboard", info, async p => {
            await edit(p);
            await p.getByRole("button", { name: "Change the rings" }).click();
            await expect(p.getByRole("dialog", { name: "Today" }).getByRole("list", { name: "Rings, in order" })).toBeVisible();
        });
    });
});
