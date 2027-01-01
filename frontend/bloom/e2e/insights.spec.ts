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

// #194: every metric can be looked at one day at a time.
test.describe("insights one day", () => {
    test("/insights/steps?range=1D steps between days", async ({ page }, info) => {
        test.skip(allOff(info.project.name), "recovery is hidden with the module off");
        // Today by name: without a day the page opens on the last one with steps, and that is yesterday once a run
        // seeded before midnight carries on after it.
        const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
        const today = new Date();
        const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
        await checkPage(page, `/insights/steps?range=1D&day=${iso(today)}`, info, async p => {
            const previous = p.getByRole("button", { name: "Previous day" });
            await expect(p.getByRole("button", { name: "Next day" })).toBeDisabled();
            await previous.click();
            await expect(p).toHaveURL(new RegExp(`range=1D&day=${iso(yesterday)}`));
            await expect(p.getByRole("button", { name: "Next day" })).toBeEnabled();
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
                await expect(p.locator(".ui-readout")).toContainText("26:25");
                await expect(p.getByRole("region", { name: "Insights" })).toContainText("Improvements1");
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

    // The first visit compiles the page on the dev server; under parallel workers that can pass the default 5 s.
    async function open(p: Page) {
        await expect(p.getByRole("heading", { name: "Training load", level: 1 })).toBeVisible({ timeout: 15_000 });
    }

    test("/insights/load", async ({ page }, info) => {
        test.skip(off(info.project.name), "training load is hidden with the module off");
        await mock(page, loadFixture());
        await checkPage(page, "/insights/load", info, async p => {
            await open(p);
            // One chart: fitness and fatigue as lines, the daily load as bars behind them.
            const chart = p.getByRole("region", { name: "Training load chart" });
            await expect(chart.locator(".tchart-line")).toHaveCount(2);
            await expect(chart.locator(".tchart-behind").first()).toBeVisible();
            await expect(chart).toContainText("Form");
            const facts = p.getByRole("region", { name: "Insights" });
            await expect(facts.locator("dt")).toHaveText(["Fitness", "Fatigue", "Form", "Last 7 days", "Sessions with a load"]);
            // The caveats are behind the "?" next to the headline.
            await p.getByRole("button", { name: "About these numbers" }).click();
            const about = p.getByRole("dialog");
            await expect(about).toContainText("7 of 42 sessions have no load (6 not rated, 1 without a time)");
            await expect(about).toContainText("3 minutes a set");
            await p.keyboard.press("Escape");
            await expect(p.getByRole("region", { name: "Cardio load from heart rate" })).toBeVisible();
            await expect(p.locator("main")).not.toContainText(/injur|risk/i);
        });
    });

    test("/insights/load (dark)", async ({ page }, info) => {
        test.skip(off(info.project.name), "training load is hidden with the module off");
        await page.addInitScript(() => localStorage.setItem("theme", "dark"));
        await mock(page, loadFixture());
        await checkPage(page, "/insights/load", info, async p => { await open(p); await expect(p.locator("html")).toHaveClass(/dark/); });
    });

    test("/insights/load (the readout follows the chart, the legend explains the lines)", async ({ page }, info) => {
        test.skip(off(info.project.name), "training load is hidden with the module off");
        await mock(page, loadFixture());
        await page.goto("/insights/load");
        await open(page);
        const chart = page.getByRole("region", { name: "Training load chart" });
        const plot = chart.locator(".tchart");
        await plot.scrollIntoViewIfNeeded();
        const box = (await plot.boundingBox())!;
        await page.mouse.move(box.x + box.width * 0.7, box.y + box.height / 2);
        await expect(chart).toContainText("Fitness · Fatigue");
        await page.getByRole("button", { name: "About Fitness" }).click();
        await expect(page.getByRole("dialog")).toContainText("what your body is used to");
    });

    test("/insights/load (under four weeks)", async ({ page }, info) => {
        test.skip(off(info.project.name), "training load is hidden with the module off");
        await mock(page, loadFixture(84, 12));
        await checkPage(page, "/insights/load", info, async p => {
            await open(p);
            await expect(p.getByRole("region", { name: "Training load chart" })).toContainText("Form in 16 days");
            await expect(p.getByRole("region", { name: "Insights" }).locator("dd").nth(2)).toHaveText("–");
        });
    });

    test("/insights/load (nothing rated and no zones)", async ({ page }, info) => {
        test.skip(off(info.project.name), "training load is hidden with the module off");
        await mock(page, loadFixture(84, 0));
        await page.goto("/insights/load");
        await expect(page.getByText("Rate how hard your sessions were in the logbook")).toBeVisible({ timeout: 15_000 });

        await mock(page, { ...loadFixture(), trimpMethod: null });
        await page.reload();
        await open(page);
        await expect(page.getByRole("link", { name: "heart-rate zones" })).toHaveAttribute("href", "/profile/body#zones");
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

// #299: recovery in hours, explained with its sources; its setting sits under Health and recovery and says when Training science is off.
test("/methods explains muscle recovery, and recovery speed is a setting", async ({ page }, info) => {
    await page.goto("/profile/preferences/health");
    await settle(page);
    const speed = page.locator(".ui-setting", { hasText: "Recovery speed" });
    if (allOff(info.project.name)) { await expect(speed).toContainText("Needs Training science."); return; }
    await expect(speed.getByRole("combobox")).toContainText("Normal");

    await page.goto("/methods");
    await expect(page.locator("#recovery")).toBeAttached();
    await expect(page.getByText("2 sets of curls with 3 reps in reserve: biceps are rested after 36 h.", { exact: false })).toBeVisible();
    for (const source of ["Morán-Navarro R. et al. (2017)", "Pelland J.C. et al. (2024)", "Robinson Z.P. et al. (2025)"])
        await expect(page.getByText(source)).toBeVisible();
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
        const amount = { sessions: 0, sets: 0, volumeKg: 0, distanceKm: 0, minutes: 0, paceSecPerKm: null };
        await page.route(url => url.pathname.endsWith("/api/insights/exercises"), route => route.fulfill({ json: {
            from: iso(-80), to: iso(0), bucket: "Week", selected: LIFT, measure: "Strength", hasEveryday: false,
            exercises: [{ exerciseId: LIFT, name: "Squat", measure: "Strength", sessions: 24, lastDay: iso(0) }],
            points: Array.from({ length: 12 }, (_, i) => ({ start: iso(-80 + i * 7), all: amount, training: amount, everyday: amount })),
            sessions: [],
        } }));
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
                const panel = p.getByRole("region", { name: "Race predictions" }).first();
                await expect(panel).toContainText("52:07");
                await expect(panel).toContainText("Run a half marathon first");
                await panel.getByRole("button", { name: "How it's worked out" }).click();
                await expect(p.getByRole("dialog")).toContainText("population default (exponent 1.06)");
                await p.keyboard.press("Escape");
            });
        });

        test(`/insights/exercises (the projection, ${theme})`, async ({ page }, info) => {
            test.skip(off(info.project.name), "predictions are off");
            await mock(page);
            if (theme === "dark") await page.addInitScript(() => localStorage.setItem("theme", "dark"));
            await checkPage(page, `/insights/exercises/${LIFT}?show=e1rm`, info, async p => {
                await expect(p.locator(".tchart-band")).toHaveAttribute("d", /^M.+Z$/);
                await expect(p.locator(".tchart-dashed")).toHaveAttribute("d", /^M.+[LC]/);
                await p.getByRole("button", { name: "About Projection" }).click();
                await expect(p.getByRole("dialog")).toContainText("typically 2.1 kg (1.8%) off");
                await p.keyboard.press("Escape");
                await expect(p.getByRole("region", { name: "Insights" })).toContainText("±2.1 kg");
                await expect(p.getByRole("region", { name: "Insights" })).toContainText("125.2–139.6 kg");
                // The last point is twelve weeks ahead: its range replaces the headline.
                await p.locator(".tchart").focus();
                await p.keyboard.press("ArrowLeft");
                await expect(p.locator(".ui-readout")).toContainText("Likely range");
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
        await page.goto(`/insights/exercises/${LIFT}?show=e1rm`);
        await expect(page.getByRole("region", { name: "Insights" })).toContainText("Records");
        await expect(page.locator(".tchart-band")).toHaveCount(0);
        // The cached preferences may say otherwise for a moment; from here on nothing may ask.
        asked.length = 0;
        await page.goto("/insights/best-efforts");
        await expect(page.locator(".ui-readout")).toContainText("26:25");
        await expect(page.getByRole("region", { name: "Race predictions" })).toHaveCount(0);
        expect(asked).toEqual([]);
    });
});

// #91: insight notes. The engine's answer is mocked: an insight needs months of data that goes together.
test.describe("insight notes", () => {
    const insight = {
        outcome: "Strength", predictor: "LaterThanUsual", effect: 4, low: 2.1, high: 5.8, unit: "Percent", better: true, step: null, stepUnit: null,
        days: 40, groupDays: 20, from: "2026-06-01", to: "2026-12-10", method: "insights-strength", topic: "Hrv", useful: null, weeks: 3, steady: false, exaggeration: 1.7,
        points: Array.from({ length: 40 }, (_, i) => ({ date: `2026-${String(6 + Math.floor(i / 10)).padStart(2, "0")}-${String(1 + (i % 10) * 2).padStart(2, "0")}`, x: i % 2, y: (i % 2 ? 2 : -2) + (i % 7) - 3 })),
    };
    const slope = { ...insight, predictor: "SleepLastNight", effect: 2, low: 1, high: 3, step: 1, stepUnit: "Hours", groupDays: null, topic: "Sleep",
        points: insight.points.map((p, i) => ({ ...p, x: (i % 9) / 4 - 1 })) };

    async function mock(page: Page, insights: unknown[]) {
        const asked: string[] = [];
        await page.route(url => url.pathname.endsWith("/api/insights/associations"), route => {
            asked.push(route.request().url());
            return route.fulfill({ json: { associations: { state: insights.length ? "Found" : "NoneFound", days: 40, neededDays: 20, tested: 5, insights, detectable: [], runningNeeds: [] } } });
        });
        await page.route(url => url.pathname.endsWith("/api/insights/associations/feedback"), route => {
            asked.push(route.request().postData() ?? "");
            return route.fulfill({ status: 204 });
        });
        return asked;
    }

    test("/insights/exercises/strength (insight)", async ({ page }, info) => {
        const asked = await mock(page, [insight, slope]);
        await checkPage(page, "/insights/exercises/strength", info, async p => {
            if (allOff(info.project.name)) {
                await settle(p);
                await expect(p.locator(".ui-note")).toHaveCount(0);
                expect(asked).toEqual([]);
                return;
            }
            await expect(p.locator(".ui-note")).toHaveCount(2);
            await expect(p.locator(".ui-note").first()).toContainText("your lifts were 4% stronger on average");
            await expect(p.locator(".ui-note").first()).toContainText("Early sign · 90% interval 2.1 to 5.8% stronger · 40 training days");
        });
    });

    for (const [n, name] of ["two groups", "an amount"].entries()) {
        test(`how do we know? (${name})`, async ({ page }, info) => {
            test.skip(allOff(info.project.name), "insights are hidden with the setting off");
            await mock(page, [insight, slope]);
            await checkPage(page, "/insights/exercises/strength", info, async p => {
                await p.getByRole("button", { name: "How do we know?" }).nth(n).click();
                const dialog = p.getByRole("dialog");
                await expect(dialog.locator(".insight-chart-dot")).toHaveCount(40);
                await expect(dialog.locator(".insight-groups > div")).toHaveCount(2);
                await expect(dialog.getByRole("link", { name: "Read the full method" })).toHaveAttribute("href", "/methods#insights-strength");
            });
        });
    }

    test("no insight shows nothing", async ({ page }, info) => {
        test.skip(allOff(info.project.name), "insights are hidden with the setting off");
        const asked = await mock(page, []);
        await page.goto("/insights/exercises/strength");
        await expect.poll(() => asked.length).toBeGreaterThan(0);
        await settle(page);
        await expect(page.locator(".ui-notes")).toHaveCount(0);
    });

    // #309: a topic's own page shows only that topic's notes, last on the page.
    test("/insights/sleep (sleep insight)", async ({ page }, info) => {
        const asked = await mock(page, [insight, slope]);
        await checkPage(page, "/insights/sleep", info, async p => {
            if (allOff(info.project.name)) {
                await settle(p);
                await expect(p.locator(".ui-note")).toHaveCount(0);
                expect(asked).toEqual([]);
                return;
            }
            const notes = p.getByRole("region", { name: "What goes together with your performance" });
            await expect(notes.locator(".ui-note")).toHaveCount(1);
            await expect(notes).toContainText("Early sign");
            await expect(notes.getByRole("button", { name: "How do we know?" })).toBeVisible();
            await expect(p.locator(".metric-body > :last-child")).toHaveClass(/ui-notes/);
        });
    });

    // #310-#312: the same block on each of these pages, last on the page.
    test("/insights/hrv (hrv insight)", async ({ page }, info) => {
        const asked = await mock(page, [insight]);
        await checkPage(page, "/insights/hrv", info, async p => {
            if (allOff(info.project.name)) {
                await settle(p);
                await expect(p.locator(".ui-note")).toHaveCount(0);
                expect(asked).toEqual([]);
                return;
            }
            const notes = p.getByRole("region", { name: "What goes together with your performance" });
            await expect(notes.locator(".ui-note")).toHaveCount(1);
            await expect(p.locator(".metric-body > :last-child")).toHaveClass(/ui-notes/);
        });
    });

    // #310-#312: the same block on each of these pages, last on the page.
    test("/insights/resting-hr (resting-hr insight)", async ({ page }, info) => {
        const asked = await mock(page, [insight]);
        await checkPage(page, "/insights/resting-hr", info, async p => {
            if (allOff(info.project.name)) {
                await settle(p);
                await expect(p.locator(".ui-note")).toHaveCount(0);
                expect(asked).toEqual([]);
                return;
            }
            const notes = p.getByRole("region", { name: "What goes together with your performance" });
            await expect(notes.locator(".ui-note")).toHaveCount(1);
            await expect(p.locator(".metric-body > :last-child")).toHaveClass(/ui-notes/);
        });
    });

    // #310-#312: the same block on each of these pages, last on the page.
    test("/insights/calories (calories insight)", async ({ page }, info) => {
        const asked = await mock(page, [{ ...insight, topic: "Nutrition" }]);
        await checkPage(page, "/insights/calories", info, async p => {
            if (allOff(info.project.name)) {
                await settle(p);
                await expect(p.locator(".ui-note")).toHaveCount(0);
                expect(asked).toEqual([]);
                return;
            }
            const notes = p.getByRole("region", { name: "What goes together with your performance" });
            await expect(notes.locator(".ui-note")).toHaveCount(1);
            await expect(p.locator(".metric-body > :last-child")).toHaveClass(/ui-notes/);
        });
    });

    // #310-#312: the same block on each of these pages, last on the page.
    test("/insights/macros (macros insight)", async ({ page }, info) => {
        const asked = await mock(page, [{ ...insight, topic: "Nutrition" }]);
        await checkPage(page, "/insights/macros", info, async p => {
            if (allOff(info.project.name)) {
                await settle(p);
                await expect(p.locator(".ui-note")).toHaveCount(0);
                expect(asked).toEqual([]);
                return;
            }
            const notes = p.getByRole("region", { name: "What goes together with your performance" });
            await expect(notes.locator(".ui-note")).toHaveCount(1);
            await expect(p.locator(".metric-body > :last-child")).toHaveClass(/ui-notes/);
        });
    });

    // #310-#312: the same block on each of these pages, last on the page.
    test("/insights/protein (protein insight)", async ({ page }, info) => {
        const asked = await mock(page, [{ ...insight, topic: "Nutrition" }]);
        await checkPage(page, "/insights/protein", info, async p => {
            if (allOff(info.project.name)) {
                await settle(p);
                await expect(p.locator(".ui-note")).toHaveCount(0);
                expect(asked).toEqual([]);
                return;
            }
            const notes = p.getByRole("region", { name: "What goes together with your performance" });
            await expect(notes.locator(".ui-note")).toHaveCount(1);
            await expect(p.locator(".metric-body > :last-child")).toHaveClass(/ui-notes/);
        });
    });

    // #310-#312: the same block on each of these pages, last on the page.
    test("/insights/protein-per-kg (protein-per-kg insight)", async ({ page }, info) => {
        const asked = await mock(page, [{ ...insight, topic: "Nutrition" }]);
        await checkPage(page, "/insights/protein-per-kg", info, async p => {
            if (allOff(info.project.name)) {
                await settle(p);
                await expect(p.locator(".ui-note")).toHaveCount(0);
                expect(asked).toEqual([]);
                return;
            }
            const notes = p.getByRole("region", { name: "What goes together with your performance" });
            await expect(notes.locator(".ui-note")).toHaveCount(1);
            await expect(p.locator(".metric-body > :last-child")).toHaveClass(/ui-notes/);
        });
    });

    // #310-#312: the same block on each of these pages, last on the page.
    test("/insights/energy-balance (energy-balance insight)", async ({ page }, info) => {
        const asked = await mock(page, [{ ...insight, topic: "Nutrition" }]);
        await checkPage(page, "/insights/energy-balance", info, async p => {
            if (allOff(info.project.name)) {
                await settle(p);
                await expect(p.locator(".ui-note")).toHaveCount(0);
                expect(asked).toEqual([]);
                return;
            }
            const notes = p.getByRole("region", { name: "What goes together with your performance" });
            await expect(notes.locator(".ui-note")).toHaveCount(1);
            await expect(p.locator(".metric-body > :last-child")).toHaveClass(/ui-notes/);
        });
    });

    // #310-#312: the same block on each of these pages, last on the page.
    test("/insights/load (load insight)", async ({ page }, info) => {
        const asked = await mock(page, [{ ...insight, topic: "Load" }]);
        await checkPage(page, "/insights/load", info, async p => {
            if (allOff(info.project.name)) {
                await settle(p);
                await expect(p.locator(".ui-note")).toHaveCount(0);
                expect(asked).toEqual([]);
                return;
            }
            const notes = p.getByRole("region", { name: "What goes together with your performance" });
            await expect(notes.locator(".ui-note")).toHaveCount(1);
            await expect(p.locator(".metric-body > :last-child")).toHaveClass(/ui-notes/);
        });
    });

    // #310-#312: the same block on each of these pages, last on the page.
    test("/insights/load (load, check-in insight)", async ({ page }, info) => {
        const asked = await mock(page, [{ ...insight, topic: "CheckIn" }]);
        await checkPage(page, "/insights/load", info, async p => {
            if (allOff(info.project.name)) {
                await settle(p);
                await expect(p.locator(".ui-note")).toHaveCount(0);
                expect(asked).toEqual([]);
                return;
            }
            const notes = p.getByRole("region", { name: "What goes together with your performance" });
            await expect(notes.locator(".ui-note")).toHaveCount(1);
            await expect(p.locator(".metric-body > :last-child")).toHaveClass(/ui-notes/);
        });
    });

    test("dismissing hides it and offers the topic", async ({ page }, info) => {
        test.skip(allOff(info.project.name), "insights are hidden with the setting off");
        const asked = await mock(page, [insight]);
        await checkPage(page, "/insights/exercises/strength", info, async p => {
            await p.getByRole("button", { name: "Dismiss this insight" }).click();
            await expect(p.getByRole("button", { name: "Don't show insights about HRV and resting heart rate" })).toBeVisible();
            await expect(p.getByRole("button", { name: "Undo" })).toBeVisible();
            expect(JSON.parse(asked[asked.length - 1])).toMatchObject({ predictor: "LaterThanUsual", dismissal: { low: 2.1, high: 5.8 } });
        });
    });
});

// #211: VO2 max estimated from a run, with the API's answers mocked.
test("last night's sleep on the dashboard opens that night, the week is one tap away", async ({ page }, info) => {
    test.skip(allOff(info.project.name), "health data is hidden with the module off");
    await page.goto("/dashboard");
    await page.getByRole("link", { name: /open sleep insights$/ }).click();
    await expect(page).toHaveURL(/\/insights\/sleep\?range=1D$/);
    await expect(page.getByRole("radio", { name: "D", exact: true })).toBeChecked();
    await page.goto("/insights/sleep");
    await expect(page.getByRole("radio", { name: "W", exact: true })).toBeChecked();
});

test.describe("VO2 max estimate", () => {
    const off = (name: string) => name.endsWith("-all-off");
    const run = "00000000-0000-4000-8000-000000000211";

    async function mock(page: Page, answer: { estimate?: boolean; watch?: number } = { estimate: true }) {
        const today = new Date().toISOString().slice(0, 10);
        await page.route(url => url.pathname.endsWith("/api/health"), route => route.fulfill({ json: {
            sleep: [], activity: [], heartRate: [], heart: answer.watch ? [{ date: today, vo2Max: answer.watch }] : [],
        } }));
        await page.route(url => url.pathname.endsWith("/api/insights/vo2-max-estimate"), route => route.fulfill({ json: {
            enabled: true, hasWatchValue: !!answer.watch,
            estimate: answer.estimate ? { value: 38.3, workoutId: run, date: today, label: "5 km", durationS: 1500 } : null,
        } }));
    }

    for (const theme of ["light", "dark"]) {
        test(`/insights/vo2-max (estimate, ${theme})`, async ({ page }, info) => {
            test.skip(off(info.project.name), "health data is hidden with the module off");
            await mock(page);
            if (theme === "dark") await page.addInitScript(() => localStorage.setItem("theme", "dark"));
            await checkPage(page, "/insights/vo2-max", info, async p => {
                const card = p.locator(".vo2-estimate");
                await expect(card).toContainText("38.3");
                await expect(card.getByRole("link", { name: "View the run" })).toHaveAttribute("href", `/logbook/${run}`);
                await card.getByRole("button", { name: "How it's worked out" }).click();
                await expect(p.getByRole("dialog")).toContainText("all-out");
                await p.keyboard.press("Escape");
            });
        });
    }

    test("without a long enough run the page says what is needed", async ({ page }, info) => {
        test.skip(off(info.project.name), "health data is hidden with the module off");
        await mock(page, {});
        await page.goto("/insights/vo2-max");
        await expect(page.getByText("a run of at least 5 km")).toBeVisible();
        await expect(page.locator(".vo2-estimate")).toHaveCount(0);
    });

    test("a watch value is shown on its own", async ({ page }, info) => {
        test.skip(off(info.project.name), "health data is hidden with the module off");
        await mock(page, { watch: 46 });
        await page.goto("/insights/vo2-max");
        await expect(page.getByText("46.0").first()).toBeVisible();
        await expect(page.locator(".vo2-estimate")).toHaveCount(0);
    });
});

// The index opens on the last answer it kept; one from before a field existed crashed the page, and reloading didn't help.
test("/insights opens after an update, with an older answer still in the browser", async ({ page }, info) => {
    test.skip(info.project.name.endsWith("-all-off"), "needs the health module");
    await page.goto("/insights");
    const kept = () => page.evaluate(() => Object.keys(localStorage).find(k => k.startsWith("bloom.swr.insights-overview.")) ?? null);
    await expect.poll(kept).not.toBeNull();
    await page.evaluate(key => {
        const { v } = JSON.parse(localStorage.getItem(key)!);
        const none = Array(7).fill(null);
        localStorage.setItem(key, JSON.stringify({ v: { ...v, health: { sleepMin: none, hrv: none, restingHr: none, steps: none, heartRate: none, vo2Max: none, spO2: none, respiratory: none, sleepStages: none, vo2MaxEstimate: null } } }));
    }, (await kept())!);
    await page.reload();
    await settle(page);
    await expect(page.getByRole("heading", { name: "Something went wrong" })).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Insights", level: 1 })).toBeVisible();
});
