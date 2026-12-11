import { expect, test, type Page } from "@playwright/test";
import { checkPage } from "./helpers.ts";
import { settle } from "./layout.ts";
import { recordsFixture } from "./activityFixture.ts";

const allOff = (name: string) => name.endsWith("-all-off");

// Steps, sleep, resting HR and HRV each have a page (Health data module). global-setup.ts seeds 60 days.
test.describe("insights recovery", () => {
    test("/insights (recovery tiles)", async ({ page }, info) => {
        await checkPage(page, "/insights", info, async p => {
            const recovery = p.getByRole("heading", { name: "Recovery" });
            // Module off: the section is hidden, and the data stays for when it's turned back on.
            if (allOff(info.project.name)) { await expect(recovery).toHaveCount(0); return; }
            await expect(recovery).toBeVisible();
            for (const key of ["sleep", "hrv", "resting-hr", "steps"]) await expect(p.locator(`a[href="/insights/${key}"]`)).toBeVisible();
        });
    });

    // The suite runs light; the charts' colours are checked against dark surfaces here.
    test("/insights/resting-hr (dark)", async ({ page }, info) => {
        test.skip(allOff(info.project.name), "recovery is hidden with the module off");
        await page.addInitScript(() => localStorage.setItem("theme", "dark"));
        await checkPage(page, "/insights/resting-hr", info, async p => {
            await expect(p.locator("html")).toHaveClass(/dark/);
            await expect(p.locator(".tchart")).toBeVisible();
        });
    });

    test("/insights/hrv (no data)", async ({ page }, info) => {
        test.skip(allOff(info.project.name), "recovery is hidden with the module off");
        await page.route(url => url.pathname.endsWith("/api/health"), route => route.fulfill({ json: { activity: [], sleep: [], heart: [] } }));
        await checkPage(page, "/insights/hrv", info, async p => {
            await expect(p.locator(".metric-empty")).toBeVisible();
            await expect(p.locator(".tchart")).toHaveCount(0);
        });
    });
});

// Personal records over every GPS activity.
test.describe("insights personal records", () => {
    const mockRecords = (page: Page) => page.route(url => url.pathname.endsWith("/api/routes/best-efforts"), route => route.fulfill({ json: recordsFixture() }));

    for (const theme of ["light", "dark"]) {
        test(`/insights/best-efforts (${theme})`, async ({ page }, info) => {
            test.skip(allOff(info.project.name), "cardio is hidden with the module off");
            await mockRecords(page);
            if (theme === "dark") await page.addInitScript(() => localStorage.setItem("theme", "dark"));
            await checkPage(page, "/insights/best-efforts", info, async p => {
                await expect(p.getByRole("heading", { name: "5 km running" })).toBeVisible();
                await expect(p.locator(".metric-headline")).toContainText("26:25");
                await expect(p.locator(".metric-facts")).toContainText("Improvements1");
            });
        });
    }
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
        await expect(p.getByRole("heading", { name: "Training load", level: 1 })).toBeVisible();
    }

    test("/insights/load", async ({ page }, info) => {
        test.skip(off(info.project.name), "training load is hidden with the module off");
        await mock(page, loadFixture());
        await checkPage(page, "/insights/load", info, async p => {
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

    test("/insights/load (dark)", async ({ page }, info) => {
        test.skip(off(info.project.name), "training load is hidden with the module off");
        await page.addInitScript(() => localStorage.setItem("theme", "dark"));
        await mock(page, loadFixture());
        await checkPage(page, "/insights/load", info, async p => { await open(p); await expect(p.locator("html")).toHaveClass(/dark/); });
    });

    test("/insights/load (the tooltip explains the lines)", async ({ page }, info) => {
        test.skip(off(info.project.name), "training load is hidden with the module off");
        await mock(page, loadFixture());
        await page.goto("/insights/load");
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

    test("/insights/load (under four weeks)", async ({ page }, info) => {
        test.skip(off(info.project.name), "training load is hidden with the module off");
        await mock(page, loadFixture(84, 12));
        await checkPage(page, "/insights/load", info, async p => {
            await open(p);
            await expect(p.locator(".load-panel")).toContainText("Fitness is still building: 12 of 28 days");
            await expect(p.locator(".load-panel dt")).toHaveText(["Fitness", "Fatigue"]);
            await expect(p.locator(".load-panel .trend-legend").first()).not.toContainText("Form");
        });
    });

    test("/insights/load (nothing rated and no zones)", async ({ page }, info) => {
        test.skip(off(info.project.name), "training load is hidden with the module off");
        await mock(page, loadFixture(84, 0));
        await page.goto("/insights/load");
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
        await expect(page.getByRole("heading", { name: "Training", exact: true })).toBeVisible();
        await expect(page.locator('a[href="/insights/load"]')).toHaveCount(0);
        await page.goto("/insights/load");
        await expect(page.getByText("Training load is turned off")).toBeVisible();
        expect(calls).toEqual([]);
        await page.goto("/methods");
        await expect(page.getByText("Training science is turned off")).toBeVisible();
    });
});

// #90: what the insight engine's method ids link to.
test("/methods explains the insights", async ({ page }, info) => {
    test.skip(info.project.name.endsWith("-all-off"), "the page is off with Training science");
    await page.goto("/methods");
    for (const id of ["insights", "insights-strength", "insights-running"])
        await expect(page.locator(`#${id}`)).toBeAttached();
    await expect(page.getByText("Benjamini Y., Hochberg Y. (1995)")).toBeVisible();
});

// #92: race times under the best efforts and a band ahead of a lift, with the API's answers mocked.
test.describe("predictions", () => {
    const off = (name: string) => name.endsWith("-all-off");
    const iso = (ahead: number) => {
        const d = new Date();
        d.setDate(d.getDate() + ahead);
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    };
    const LIFT = "00000000-0000-4000-8000-0000000000aa";

    const race = (key: string, label: string, seconds: number | null, neededLabel: string | null = null) => ({
        key, label, seconds, fastSeconds: seconds && seconds * 0.97, slowSeconds: seconds && seconds * 1.03, neededLabel, fromLabel: "5 km", fromSeconds: 1500, fromDate: iso(-5),
    });

    async function mock(page: Page) {
        const asked: string[] = [];
        page.on("request", r => { if (/\/api\/predictions\//.test(r.url())) asked.push(r.url()); });
        await page.route(url => url.pathname.endsWith("/api/routes/best-efforts"), route => route.fulfill({ json: recordsFixture() }));
        await page.route(url => url.pathname.endsWith("/api/predictions/races"), route => route.fulfill({ json: { predictions: {
            exponent: 1.06, personal: false, typicalErrorPct: 3, checks: 5,
            races: [race("10k", "10 km", 3127), race("half", "Half marathon", null, "10 km"), race("marathon", "Marathon", null, "Half marathon")],
        } } }));
        const sessions = Array.from({ length: 24 }, (_, i) => ({
            workoutId: `00000000-0000-4000-8000-0000000001${String(i).padStart(2, "0")}`, date: iso(-(23 - i) * 3), e1rmKg: 100 + i + (i % 3), heaviestKg: 90 + i, repsAtHeaviest: 3, sets: 4, volumeKg: 2000, isRecord: i === 20,
        }));
        await page.route(url => url.pathname.endsWith("/api/insights/lifts"), route => route.fulfill({ json: {
            from: iso(-80), to: iso(0), selected: LIFT, sessions,
            lifts: [{ exerciseId: LIFT, name: "Squat", sessions: 24, currentE1rmKg: 125, changePct: 25, spark: [100, 110, 125] }],
        } }));
        await page.route(url => url.pathname.endsWith(`/api/predictions/lifts/${LIFT}`), route => route.fulfill({ json: { prediction: {
            days: Array.from({ length: 85 }, (_, i) => ({ date: iso(i), kg: 124 + i * 0.1, lowKg: 121 + i * 0.05, highKg: 127 + i * 0.15 })),
            sessions: 24, typicalErrorKg: 2.1, typicalErrorPct: 1.8, checks: 12,
        } } }));
        return asked;
    }

    for (const theme of ["light", "dark"]) {
        test(`/insights/best-efforts (race predictions, ${theme})`, async ({ page }, info) => {
            test.skip(off(info.project.name), "cardio is hidden with the module off");
            await mock(page);
            if (theme === "dark") await page.addInitScript(() => localStorage.setItem("theme", "dark"));
            await checkPage(page, "/insights/best-efforts", info, async p => {
                const panel = p.locator(".race-predictions");
                await expect(panel).toContainText("52:07");
                await expect(panel).toContainText("population default (exponent 1.06)");
                await expect(panel).toContainText("Run a half marathon first");
            });
        });

        test(`/insights/lifts (the projection, ${theme})`, async ({ page }, info) => {
            test.skip(off(info.project.name), "predictions are off");
            await mock(page);
            if (theme === "dark") await page.addInitScript(() => localStorage.setItem("theme", "dark"));
            await checkPage(page, "/insights/lifts", info, async p => {
                await expect(p.locator(".tchart-band")).toHaveAttribute("d", /^M.+Z$/);
                await expect(p.locator(".tchart-dashed")).toHaveAttribute("d", /^M.+L/);
                await expect(p.locator(".metric-legend")).toContainText("typically 2.1 kg (1.8%) off");
                await expect(p.locator(".metric-facts")).toContainText("±2.1 kg");
                await expect(p.locator(".metric-facts")).toContainText("125.2–139.6 kg");
                // The last point is twelve weeks ahead: its range replaces the headline.
                await p.locator(".tchart").focus();
                await p.keyboard.press("ArrowLeft");
                await expect(p.locator(".metric-headline")).toContainText("Likely range");
            });
        });
    }

    test("off: no predictions, and nothing asked", async ({ page }) => {
        await page.route(url => url.pathname.endsWith("/api/users/me/preferences"), async route => {
            const prefs = await (await route.fetch()).json();
            prefs.feedback.predictions = false;
            prefs.modules.cardio = true;
            return route.fulfill({ json: prefs });
        });
        const asked = await mock(page);
        await page.goto("/insights/lifts");
        await expect(page.locator(".metric-facts")).toContainText("Records");
        await expect(page.locator(".tchart-band")).toHaveCount(0);
        // The cached preferences may say otherwise for a moment; from here on nothing may ask.
        asked.length = 0;
        await page.goto("/insights/best-efforts");
        await expect(page.locator(".metric-headline")).toContainText("26:25");
        await expect(page.locator(".race-predictions")).toHaveCount(0);
        expect(asked).toEqual([]);
    });
});
