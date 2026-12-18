import { expect, test, type Page } from "@playwright/test";
import { checkPage } from "./helpers.ts";

// #79: the Today card on the dashboard. Health data is supplied here so every viewport shows the same morning.
const off = (name: string) => name.endsWith("-all-off");

const signal = (key: string, state: string | null, latest: number | null, weekMean: number | null) => ({
    signal: key, source: "Oura", state, baseline: state ? "Stable" : "Building", days: state ? 60 : 9,
    latest, weekMean, low: null, high: null, reason: `${key}: your baseline is still being built (9 of 14 days).`, note: null,
});
const reduced = {
    date: "2026-12-10", state: "Reduced", baseline: "Stable",
    reasons: ["HRV is 18% below your normal: 48 ms over the last 7 days (normal 55 ms to 61 ms)."],
    signals: [signal("Hrv", "Below", 47, 48), signal("RestingHr", "Within", 52, 51.4), signal("Sleep", "Within", 445, 440)],
};
const day = {
    activity: [{ date: "2026-12-10", source: "Garmin", steps: 6412, activeKcal: null, distanceM: null, floors: null, activeMinutes: null }],
    sleep: [{
        date: "2026-12-10", source: "Oura", startUtc: "2026-12-09T22:30:00Z", endUtc: "2026-12-10T06:20:00Z", utcOffsetMinutes: 60,
        asleepMin: 445, awakeMin: 25, lightMin: 240, deepMin: 95, remMin: 110, efficiencyPct: 94, score: 82,
        bedtime: "23:30:00", wakeTime: "07:20:00",
    }],
    heart: [],
};
const nothing = { activity: [], sleep: [], heart: [] };

async function mockToday(page: Page, readiness: unknown, health: unknown) {
    await page.route(url => url.pathname.endsWith("/api/health/readiness"), route => route.fulfill({ json: { readiness } }));
    await page.route(url => url.pathname.endsWith("/api/health"), route => route.fulfill({ json: health }));
}

const card = (page: Page) => page.locator(".today-widget");

test.describe("today card", () => {
    test("/dashboard (today, recovery reduced)", async ({ page }, info) => {
        test.skip(off(info.project.name), "health data is off for this user");
        await mockToday(page, reduced, day);
        await checkPage(page, "/dashboard", info, async p => {
            await expect(card(p)).toContainText("Recovery is a bit low");
            await card(p).getByRole("button", { name: "Why?" }).click();
            await expect(p.getByRole("dialog")).toContainText("HRV is 18% below your normal");
            await expect(card(p)).toContainText("7 h 25 min");
            await expect(card(p)).toContainText("6,412");
        });
    });

    test("/dashboard (today, HRV swinging more than usual)", async ({ page }, info) => {
        test.skip(off(info.project.name), "health data is off for this user");
        await mockToday(page, { ...reduced, variation: { state: "Above", cv: 12.4, usual: 3.1, reason: "x" } }, day);
        await checkPage(page, "/dashboard", info, async p => {
            await card(p).getByRole("button", { name: "Why?" }).click();
            await expect(p.getByRole("dialog")).toContainText("HRV is more up and down than usual");
        });
    });

    test("/dashboard (today, dark)", async ({ page }, info) => {
        test.skip(off(info.project.name), "health data is off for this user");
        await page.addInitScript(() => localStorage.setItem("theme", "dark"));
        await mockToday(page, { ...reduced, state: "Low" }, day);
        await checkPage(page, "/dashboard", info, async p => { await expect(card(p)).toContainText("Recovery is low"); });
    });

    test("/dashboard (today, baseline building and no sleep yet)", async ({ page }, info) => {
        test.skip(off(info.project.name), "health data is off for this user");
        await mockToday(page, {
            ...reduced, state: "Building", baseline: "Building", reasons: ["HRV: your baseline is still being built (9 of 14 days)."],
            signals: [signal("Hrv", null, 50, null)],
        }, { ...nothing, activity: day.activity });
        await checkPage(page, "/dashboard", info, async p => {
            // While the baseline builds: one line, when readiness starts and what's in, no "not in yet" tiles.
            await expect(card(p)).toContainText("Readiness in 5 days");
            await expect(card(p)).not.toContainText("not in yet");
        });
    });

    test("/dashboard (today, nothing connected)", async ({ page }, info) => {
        test.skip(off(info.project.name), "health data is off for this user");
        await mockToday(page, { ...reduced, state: "NoData", signals: [], reasons: [] }, nothing);
        await checkPage(page, "/dashboard", info, async p => {
            await expect(card(p).getByRole("link", { name: "Connect an app" })).toHaveAttribute("href", "/profile/connections");
        });
    });

    test("/dashboard (today, readiness card off)", async ({ page }, info) => {
        test.skip(info.project.name !== "desktop" && info.project.name !== "phone", "one run per form factor");
        await mockToday(page, null, day);
        await page.goto("/dashboard");
        await expect(card(page)).toContainText("7 h 25 min");
        await expect(card(page)).not.toContainText("Recovery");
        await expect(card(page)).not.toContainText("HRV");
    });

    test("/dashboard (today, starts a template)", async ({ page }, info) => {
        test.skip(info.project.name !== "desktop" && info.project.name !== "phone", "one run per form factor");
        await page.goto("/dashboard");
        // The seed user has templates; whichever is up next is the one that opens.
        const name = await card(page).locator(".up-next-name").innerText();
        await card(page).getByRole("button", { name: "Start" }).click();
        await expect(page).toHaveURL(/\/logbook/);
        await expect.poll(async () => `${await page.locator("main").innerText()} ${(await page.locator("main input").evaluateAll(els => els.map(e => (e as HTMLInputElement).value))).join(" ")}`).toContain(name);
    });

    test("/dashboard (today with everything off)", async ({ page }, info) => {
        test.skip(!off(info.project.name), "only for the user with everything off");
        await page.goto("/dashboard");
        await expect(card(page)).toBeVisible();
        await page.waitForLoadState("networkidle");
        await expect(card(page).locator(".today-facts, .today-readiness, .today-empty")).toHaveCount(0);
    });
});
