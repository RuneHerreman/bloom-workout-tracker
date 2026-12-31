import { expect, test, type Page } from "@playwright/test";
import { checkPage } from "./helpers.ts";
import { recordsFixture } from "./activityFixture.ts";

// Levels (Beginner to Elite) under a PR and a best time. Off by default, so the setting is switched on here.
const BENCH = "019d059e-d220-71db-8a1a-ec7569490001";
const bench = (show: string) => `/insights/exercises/${BENCH}?show=${show}&range=1Y`;
const RUN = "/insights/best-efforts/running-5k";
const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);

async function mock(page: Page, { on = true, sex = "Male" as string | null } = {}) {
    test.skip(test.info().project.name.endsWith("-all-off"), "hidden with the modules off");
    await page.route(url => url.pathname.endsWith("/api/users/me/preferences"), async route => {
        if (route.request().method() !== "GET") return route.continue();
        const json = await (await route.fetch()).json();
        json.feedback.peerComparison = on;
        await route.fulfill({ json });
    });
    await page.route(url => url.pathname.endsWith("/api/users/me"), async route => {
        if (route.request().method() !== "GET") return route.continue();
        const json = await (await route.fetch()).json();
        await route.fulfill({ json: { ...json, sex, birthDate: `${new Date().getFullYear() - 30}-01-01`, weight: 78 } });
    });
    await page.route(url => url.pathname.endsWith("/api/routes/best-efforts"), route => route.fulfill({ json: recordsFixture() }));
    // The PR is from before the year on screen, and the estimate is well above it.
    const session = (n: number, date: string, heaviestKg: number, repsAtHeaviest: number, e1rmKg: number) =>
        ({ workoutId: `00000000-0000-4000-8000-00000000030${n}`, date, e1rmKg, heaviestKg, repsAtHeaviest, sets: 3, volumeKg: 2000, isRecord: false });
    await page.route(url => url.pathname.endsWith("/api/insights/lifts"), route => {
        const from = new URL(route.request().url()).searchParams.get("from");
        const sessions = [session(1, daysAgo(800), 100, 2, 106), session(2, daysAgo(200), 90, 8, 130), session(3, daysAgo(20), 95, 3, 103)].filter(s => !from || s.date >= from);
        return route.fulfill({ json: { from: from ?? daysAgo(800), to: daysAgo(0), selected: BENCH, sessions,
            lifts: [{ exerciseId: BENCH, name: "Bench Press", sessions: sessions.length, currentE1rmKg: 103, changePct: null, spark: [] }] } });
    });
}

test.describe("levels", () => {
    for (const theme of ["light", "dark"]) {
        test(`a lift, from your PR and not the estimate (${theme})`, async ({ page }, info) => {
            await mock(page);
            if (theme === "dark") await page.addInitScript(() => localStorage.setItem("theme", "dark"));
            await checkPage(page, bench("heaviest"), info, async p => {
                await p.getByRole("button", { name: "Intermediate" }).click();
                const levels = p.getByRole("dialog");
                await expect(levels.locator(".you")).toContainText("Your PR, 2 reps");
                await expect(levels.locator(".you")).toContainText("100 kg");
                await expect(levels).toContainText("24 kg to Advanced");
                await expect(levels.getByRole("listitem")).toHaveText([/Elite\s*154 kg/, /Advanced\s*124 kg/, /You/, /Intermediate\s*97 kg/, /Novice\s*68 kg/, /Beginner/]);
                await expect(levels.getByRole("link", { name: "About these tables" })).toHaveAttribute("href", "/methods#peer-norms");
            });
        });

        test(`a run, from your best time (${theme})`, async ({ page }, info) => {
            await mock(page);
            if (theme === "dark") await page.addInitScript(() => localStorage.setItem("theme", "dark"));
            await checkPage(page, RUN, info, async p => {
                await p.getByRole("button", { name: "Novice" }).click();
                const levels = p.getByRole("dialog");
                await expect(levels).toContainText("0:47 to Intermediate");
                await expect(levels).toContainText("49% of world-record speed");
                await expect(levels.getByRole("listitem")).toHaveText([/Elite\s*18:19/, /Advanced\s*21:22/, /Intermediate\s*25:38/, /You.*26:25/, /Novice\s*32:03/, /Beginner/]);
            });
        });
    }

    test("the popup closes on Escape and gives the focus back", async ({ page }) => {
        await mock(page);
        await page.goto(bench("heaviest"));
        const mark = page.getByRole("button", { name: "Intermediate" });
        await mark.click();
        await expect(page.getByRole("dialog")).toBeVisible();
        await page.keyboard.press("Escape");
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await expect(mark).toBeFocused();
    });

    test("only under the PR, not the estimate", async ({ page }) => {
        await mock(page);
        await page.goto(bench("e1rm"));
        await expect(page.locator(".metric-main .ui-readout")).toContainText("103");
        await expect(page.locator(".level-mark")).toHaveCount(0);
    });

    test("off, there is no level", async ({ page }) => {
        await mock(page, { on: false });
        for (const [path, text] of [[bench("heaviest"), "95"], [RUN, "26:25"]]) {
            await page.goto(path);
            await expect(page.locator(".metric-main .ui-readout")).toContainText(text);
            await expect(page.locator(".level-mark, .level-missing")).toHaveCount(0);
        }
    });

    test("without a sex in the profile it asks for it", async ({ page }) => {
        await mock(page, { sex: null });
        await page.goto(bench("heaviest"));
        await expect(page.getByRole("link", { name: "Add your sex, birth date and weight to see your level" })).toHaveAttribute("href", "/profile/body");
    });
});
