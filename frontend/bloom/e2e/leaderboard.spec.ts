import { expect, test } from "@playwright/test";
import { checkPage } from "./helpers.ts";

// The leaderboard with the API's answer mocked: how many people there are decides what it looks like.
const person = (username: string, totalVolumeKg: number, newPrs: number, isCurrentUser = false) =>
    ({ username, isCurrentUser, totalVolumeKg, newPrs, activeDays: 4, workouts: 5, isHidden: false });
const PEOPLE = [person("anna", 48_200, 4), person("frans", 39_100, 0, true), person("a_username_that_is_really_very_long", 30_500, 2), person("lise", 8_200, 0)];
const LEADERBOARD = (url: URL) => url.pathname.endsWith("/api/leaderboard");

test.describe("leaderboard", () => {
    test.beforeEach(async ({ page }, info) => {
        test.skip(info.project.name.endsWith("-all-off"), "the page is off");
        await page.emulateMedia({ reducedMotion: "reduce" });
    });

    test("a podium for three, the list starts at fourth, and a row opens what's shared", async ({ page }, info) => {
        await page.route(LEADERBOARD, route => route.fulfill({ json: { year: 2026, month: 12, entries: PEOPLE } }));
        await checkPage(page, "/review/leaderboard", info, async p => {
            await expect(p.getByRole("list", { name: "Top three" }).getByRole("button")).toHaveCount(3);
            const rows = p.getByRole("list", { name: "Ranking" }).getByRole("button");
            await expect(rows).toHaveCount(1);
            await rows.first().click();
            const sheet = p.getByRole("dialog", { name: "lise" });
            await expect(sheet.getByText("8,200 kg")).toBeVisible();
            await expect(sheet.getByText("#4 of 4").first()).toBeVisible();
        });
    });

    test("no podium for two, and a metric nobody scored says so", async ({ page }) => {
        await page.route(LEADERBOARD, route => route.fulfill({ json: { year: 2026, month: 12, entries: [person("anna", 900, 0), person("frans", 800, 0, true)] } }));
        await page.goto("/review/leaderboard");
        await expect(page.getByRole("list", { name: "Ranking" }).getByRole("listitem")).toHaveCount(2);
        await expect(page.getByRole("list", { name: "Top three" })).toHaveCount(0);
        await page.getByRole("radio", { name: "New PRs" }).click();
        await expect(page.getByText(/^No new PRs in \w+ yet\.$/)).toBeVisible();
    });

    test("someone who hasn't joined can join", async ({ page }, info) => {
        let hidden = true;
        await page.route(LEADERBOARD, route => route.fulfill({ json: { year: 2026, month: 12, entries: PEOPLE.map(p => ({ ...p, isHidden: hidden && p.isCurrentUser })) } }));
        await page.route(url => url.pathname.endsWith("/api/users/me/preferences"), async route => {
            if (route.request().method() !== "PATCH") return route.fallback();
            expect(route.request().postDataJSON()).toEqual({ privacy: { showOnLeaderboard: true } });
            hidden = false;
            const saved = await route.fetch({ method: "GET", postData: undefined });
            return route.fulfill({ response: saved });
        });
        await checkPage(page, "/review/leaderboard", info, async p => {
            await expect(p.getByRole("form", { name: "Join the leaderboard" })).toBeVisible();
        });
        await page.getByRole("button", { name: "Join", exact: true }).click();
        await expect(page.getByRole("form", { name: "Join the leaderboard" })).toHaveCount(0);
    });

    test("a failed load can be tried again", async ({ page }) => {
        let fail = true;
        await page.route(LEADERBOARD, route => fail ? route.fulfill({ status: 500, json: {} }) : route.fulfill({ json: { year: 2026, month: 12, entries: PEOPLE } }));
        await page.goto("/review/leaderboard");
        await expect(page.getByText("Couldn't load the leaderboard.")).toBeVisible();
        fail = false;
        await page.getByRole("button", { name: "Try again" }).click();
        await expect(page.getByText("anna").first()).toBeVisible();
    });
});
