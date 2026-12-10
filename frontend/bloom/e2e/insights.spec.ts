import { expect, test, type Page } from "@playwright/test";
import { checkPage } from "./helpers.ts";
import { settle } from "./layout.ts";
import { recordsFixture } from "./activityFixture.ts";

// Steps, sleep, resting HR and HRV live on a tab of Insights (Health data module). global-setup.ts seeds 60 days.
test.describe("insights health tab", () => {
    test("/insights (health)", async ({ page }, info) => {
        const allOff = info.project.name.endsWith("-all-off");
        await checkPage(page, "/insights", info, async p => {
            const tab = p.getByRole("tab", { name: "Health" });
            if (allOff) {
                // Module off: the tab is hidden, and the data stays for when it's turned back on.
                await expect(tab).toHaveCount(0);
                return;
            }
            await tab.click();
            await expect(p.getByRole("heading", { name: "Resting heart rate" })).toBeVisible();
            await expect(p.locator(".health-chart")).toHaveCount(4);
            await expect(p.getByText("7-day average").first()).toBeVisible();
        });
    });

    // The suite runs light; the health charts' colours (band, goal, bars) are checked against dark surfaces here.
    test("/insights (health, dark)", async ({ page }, info) => {
        test.skip(info.project.name.endsWith("-all-off"), "the Health tab is hidden with the module off");
        await page.addInitScript(() => localStorage.setItem("theme", "dark"));
        await checkPage(page, "/insights", info, async p => {
            await p.getByRole("tab", { name: "Health" }).click();
            await expect(p.locator("html")).toHaveClass(/dark/);
            await expect(p.locator(".health-chart")).toHaveCount(4);
        });
    });

    test("/insights (health, no data)", async ({ page }, info) => {
        test.skip(info.project.name.endsWith("-all-off"), "the Health tab is hidden with the module off");
        await page.route(url => url.pathname.endsWith("/api/health"), route => route.fulfill({ json: { activity: [], sleep: [], heart: [] } }));
        await checkPage(page, "/insights", info, async p => {
            await p.getByRole("tab", { name: "Health" }).click();
            await expect(p.getByRole("heading", { name: "No health data yet" })).toBeVisible();
            await expect(p.getByRole("link", { name: "Profile → Access tokens" })).toBeVisible();
        });
    });
});

// Personal records over every GPS activity sit on the Cardio tab of Insights.
test.describe("insights personal records", () => {
    const mockRecords = (page: Page) => page.route(url => url.pathname.endsWith("/api/routes/best-efforts"), route => route.fulfill({ json: recordsFixture() }));

    test("/insights (cardio, personal records)", async ({ page }, info) => {
        test.skip(info.project.name.endsWith("-all-off"), "the Cardio tab is hidden with the module off");
        await mockRecords(page);
        await checkPage(page, "/insights", info, async p => {
            await p.getByRole("tab", { name: "Cardio" }).click();
            const panel = p.getByTestId("personal-records");
            await expect(panel).toBeVisible();
            await expect(panel.getByTestId("record-5k")).toContainText("26:25");
            await expect(panel.getByTestId("record-5k")).toContainText("Improved 1 time");
            await expect(panel.getByTestId("record-power-20m")).toContainText("262 W");
            await expect(panel.getByRole("heading", { name: "Cycling" })).toBeVisible();
            await expect(panel.getByTestId("pr-badge")).toHaveCount(1);   // only the 5 km, set inside the period
        });
    });

    test("/insights (cardio, personal records, dark)", async ({ page }, info) => {
        test.skip(info.project.name.endsWith("-all-off"), "the Cardio tab is hidden with the module off");
        await mockRecords(page);
        await page.addInitScript(() => localStorage.setItem("theme", "dark"));
        await checkPage(page, "/insights", info, async p => {
            await p.getByRole("tab", { name: "Cardio" }).click();
            await expect(p.locator("html")).toHaveClass(/dark/);
            await expect(p.getByTestId("personal-records")).toBeVisible();
        });
    });

    test("the records stay, the PR badge goes when PR celebrations are off", async ({ page }, info) => {
        test.skip(info.project.name.endsWith("-all-off"), "the Cardio tab is hidden with the module off");
        await mockRecords(page);
        await page.route(url => url.pathname.endsWith("/api/users/me/preferences"), async route => {
            if (route.request().method() !== "GET") return route.continue();
            const body = await (await route.fetch()).json();
            await route.fulfill({ json: { ...body, feedback: { ...body.feedback, prCelebrations: false } } });
        });
        await page.goto("/insights");
        await settle(page);
        await page.getByRole("tab", { name: "Cardio" }).click();
        await expect(page.getByTestId("record-5k")).toBeVisible();
        await expect(page.getByTestId("pr-badge")).toHaveCount(0);
    });
});

// #87: fitness, fatigue and form. The API's answer is mocked, so every viewport shows the same twelve weeks.
test.describe("insights training load", () => {
    const off = (name: string) => name.endsWith("-all-off");

    function loadFixture(days = 84, data = days) {
        let fitness = 0, fatigue = 0;
        return {
            days: Array.from({ length: days }, (_, i) => {
                const d = new Date();
                d.setDate(d.getDate() - (days - 1 - i));
                const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
                const since = i - (days - data), started = since >= 0, missing = i % 12 === 5 ? 1 : 0;
                const load = missing ? null : started && i % 2 === 0 ? 280 + (i % 7) * 40 + i * 2 : 0;
                if (started && load !== null) { fitness += (load - fitness) / 42; fatigue += (load - fatigue) / 7; }
                return { date, load, missing, fitness: started ? fitness : null, fatigue: started ? fatigue : null,
                    form: since >= 27 ? fitness - fatigue : null, trimp: i % 4 === 0 ? 60 + (i % 5) * 15 : null };
            }),
            fitnessDays: 42, fatigueDays: 7, minutesPerSet: 3, building: data < 28, dataDays: data, ramp: data < 28 ? null : 8.4,
            coverage: { sessions: 42, notRated: 6, noLength: 1, estimatedLength: 20 }, trimpMethod: "Banister" as string | null, heartRateSessions: 21,
        };
    }

    const mock = (page: Page, load: unknown) =>
        page.route(url => url.pathname.endsWith("/api/training-load"), route => route.fulfill({ json: { load } }));

    async function open(p: Page) {
        await p.getByRole("tab", { name: "Load" }).click();
        await expect(p.getByRole("heading", { name: "Training load" })).toBeVisible();
    }

    test("/insights (load)", async ({ page }, info) => {
        test.skip(off(info.project.name), "the Load tab is hidden with the module off");
        await mock(page, loadFixture());
        await checkPage(page, "/insights", info, async p => {
            await open(p);
            const panel = p.locator(".load-panel");
            await expect(panel.locator(".load-chart .recharts-line")).toHaveCount(3);
            await expect(panel.locator(".load-bars")).toHaveCount(1);
            await expect(panel.locator("dt")).toHaveText(["Fitness", "Fatigue", "Form", "Last 7 days"]);
            await expect(panel).toContainText("7 of 42 sessions have no load (6 not rated, 1 without a time)");
            await expect(panel).toContainText("3 minutes a set");
            await expect(p.getByRole("heading", { name: "Cardio load from heart rate" })).toBeVisible();
            await expect(p.locator("main")).not.toContainText(/injur|risk/i);
        });
    });

    test("/insights (load, dark)", async ({ page }, info) => {
        test.skip(off(info.project.name), "the Load tab is hidden with the module off");
        await page.addInitScript(() => localStorage.setItem("theme", "dark"));
        await mock(page, loadFixture());
        await checkPage(page, "/insights", info, async p => { await open(p); await expect(p.locator("html")).toHaveClass(/dark/); });
    });

    test("/insights (load, the tooltip explains the lines)", async ({ page }, info) => {
        test.skip(off(info.project.name), "the Load tab is hidden with the module off");
        await mock(page, loadFixture());
        await page.goto("/insights");
        await open(page);
        const chart = page.locator(".load-chart");
        await chart.scrollIntoViewIfNeeded();
        const box = (await chart.boundingBox())!;
        await page.mouse.move(box.x + box.width * 0.7, box.y + box.height / 2);
        for (const text of ["Fitness, what you're used to", "Fatigue, what you still carry", "Form, fitness − fatigue", "Load that day"])
            await expect(chart.locator(".viz-tooltip")).toContainText(text);
        await page.getByRole("button", { name: "What is form?" }).click();
        await expect(page.getByRole("tooltip")).toContainText("Fitness minus fatigue");
    });

    test("/insights (load, under four weeks)", async ({ page }, info) => {
        test.skip(off(info.project.name), "the Load tab is hidden with the module off");
        await mock(page, loadFixture(84, 12));
        await checkPage(page, "/insights", info, async p => {
            await open(p);
            await expect(p.locator(".load-panel")).toContainText("Fitness is still building: 12 of 28 days");
            await expect(p.locator(".load-panel dt")).toHaveText(["Fitness", "Fatigue"]);
            await expect(p.locator(".load-panel .trend-legend").first()).not.toContainText("Form");
        });
    });

    test("/insights (load, nothing rated and no zones)", async ({ page }, info) => {
        test.skip(off(info.project.name), "the Load tab is hidden with the module off");
        await mock(page, loadFixture(84, 0));
        await page.goto("/insights");
        await page.getByRole("tab", { name: "Load" }).click();
        await expect(page.getByRole("heading", { name: "No training load yet" })).toBeVisible();

        await mock(page, { ...loadFixture(), trimpMethod: null });
        await page.reload();
        await open(page);
        await expect(page.getByRole("link", { name: "heart-rate zones" })).toHaveAttribute("href", "/profile/zones");
    });

    test("/insights (load, off: hidden and not asked for)", async ({ page }, info) => {
        test.skip(!off(info.project.name), "only for the user with everything off");
        const calls: string[] = [];
        page.on("request", r => { if (r.url().includes("/training-load")) calls.push(r.url()); });
        await page.goto("/insights");
        await settle(page);
        await expect(page.getByRole("tab", { name: "Strength" })).toBeVisible();
        await expect(page.getByRole("tab", { name: "Load" })).toHaveCount(0);
        expect(calls).toEqual([]);
        await page.goto("/methods");
        await expect(page.getByText("Training science is turned off")).toBeVisible();
    });
});
