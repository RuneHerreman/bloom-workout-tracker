import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { findLayoutIssues, formatIssues, settle } from "./layout.ts";
import { appRoutes, publicRoutes } from "./routes.ts";
import { API_URL } from "../playwright.config.ts";
import { ACTIVITY_ID, bestEffortsFixture, recordsFixture, streamsFixture } from "./activityFixture.ts";
import { countWhere, manyRoutes, overlappingRoutes, type FixtureRoute } from "./routeExplorerFixture.ts";

/**
 * For every page × every viewport project:
 *   1. nothing is clipped or scrolls sideways, text isn't cut, touch targets are big enough (layout.ts)
 *   2. no serious/critical WCAG 2.2 AA violations (axe-core)
 *   3. a full-page screenshot is attached to the HTML report, for eyeballing the flow per band
 */
async function checkPage(page: Page, path: string, testInfo: TestInfo, interact?: (page: Page) => Promise<void>) {
    const errors: string[] = [];
    page.on("pageerror", e => errors.push(e.message));

    await page.goto(path);
    await settle(page);
    expect(new URL(page.url()).pathname, "page redirected; is the seed user logged in?").toBe(path);

    if (interact) {
        await interact(page);
        await settle(page);
    }

    await testInfo.attach("full-page", { body: await page.screenshot({ fullPage: true }), contentType: "image/png" });

    const touch = !!testInfo.project.use.hasTouch;
    const issues = await findLayoutIssues(page, { touch });
    // Soft assertions: one run reports layout, a11y and runtime errors together. Counts keep the output
    // to our own readable message instead of a deep-equality dump.
    expect.soft(issues.length, `Layout issues on ${path} at ${testInfo.project.name}:\n${formatIssues(issues)}\n`).toBe(0);

    const axe = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
        .analyze();
    const blocking = axe.violations.filter(v => v.impact === "serious" || v.impact === "critical");
    const summary = blocking.map(v => `  [axe:${v.id}] ${v.help}\n      ${v.nodes.slice(0, 4).map(n => n.target.join(" ")).join("\n      ")}`).join("\n");
    expect.soft(blocking.length, `Accessibility violations on ${path} at ${testInfo.project.name}:\n${summary}\n`).toBe(0);

    expect.soft(errors, "uncaught errors in the page").toEqual([]);
}

test.describe("public pages", () => {
    test.use({ storageState: { cookies: [], origins: [] } });
    for (const path of publicRoutes) test(path, async ({ page }, info) => checkPage(page, path, info));
});

test.describe("app pages", () => {
    for (const path of appRoutes) test(path, async ({ page }, info) => checkPage(page, path, info));
});

// The session-effort tile (Foster CR-10) only shows once a saved log is open; its picker opens on tap.
test.describe("logbook with a session open", () => {
    test("/logbook (session effort)", async ({ page }, info) => {
        // The all-off user has no history and the session-effort prompt is set to never.
        test.skip(info.project.name.endsWith("-all-off"), "needs a saved log and the RPE prompt on");
        await checkPage(page, "/logbook", info, async p => {
            await p.locator(".sidebar-card:not(.draft)").first().click();
            // The Effort tile opens a popover (wide screens) or a bottom sheet with a slider (phones).
            await p.locator(".effort-btn").click();
            await p.getByRole("dialog").waitFor();
        });
    });
});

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

// The Google Health card only shows when the instance has a Google client; the status is mocked to show it connected.
test.describe("connected apps with Google Health", () => {
    test("/profile/apps (google health)", async ({ page }, info) => {
        test.skip(info.project.name.endsWith("-all-off"), "the card is hidden with the Health data module off");
        await page.route(url => url.pathname.endsWith("/api/google-health/status"), route => route.fulfill({
            json: { available: true, connected: true, connectedAt: "2026-11-02T08:00:00Z", lastSyncedAt: "2026-12-05T04:00:00Z", webhooks: true },
        }));
        await checkPage(page, "/profile/apps", info, async p => {
            // The card waits for preferences and status to load, which can be slow under the parallel suite.
            await expect(p.getByText("Google Health", { exact: true })).toBeVisible({ timeout: 15_000 });
            await p.getByRole("button", { name: "Disconnect" }).last().click();
            await expect(p.getByRole("group", { name: "Disconnect Google Health" })).toBeVisible();
        });
    });
});

// The weekly review (#81). The API answer is mocked so every card has something in it; the toggles then decide what shows.
const metrics = (scale: number) => ({
    sessions: 3 * scale, activeDays: 3 * scale, sets: 18 * scale, volumeKg: 9200 * scale,
    setsByMuscleGroup: [{ muscleGroup: "Chest", sets: 8 * scale }, { muscleGroup: "Back", sets: 6 * scale }, { muscleGroup: "Legs", sets: 4 * scale }],
    cardio: { sessions: 2 * scale, distanceKm: 12.5 * scale, durationMinutes: 75 * scale },
    health: { avgSleepMinutes: 450, avgRestingHr: 52, avgSteps: 9000, weightKg: 80, weightChangeKg: -0.8 },
});
const reviewFor = (from: string, to: string) => ({
    from, to, days: 7, current: metrics(1), previous: metrics(0.75), average: metrics(0.9), averagePeriods: 4,
    prs: [{ exerciseId: "00000000-0000-0000-0000-000000000001", exerciseName: "Bench press", weightKg: 100, previousBestKg: 95, date: from }],
    goal: { weeklyActiveDays: 4, periodTarget: 4, activeDays: 3, reached: false },
});

test.describe("weekly review", () => {
    test.beforeEach(async ({ page }) => {
        await page.route(url => url.pathname.endsWith("/api/review/period"), route => {
            const q = new URL(route.request().url()).searchParams;
            return route.fulfill({ json: reviewFor(q.get("from")!, q.get("to")!) });
        });
    });

    test("/review/week (all cards)", async ({ page }, info) => {
        const allOff = info.project.name.endsWith("-all-off");
        await checkPage(page, "/review/week", info, async p => {
            await expect(p.getByRole("heading", { name: "Sets per muscle group" })).toBeVisible();
            await expect(p.getByText("Bench press")).toBeVisible();
            await expect(p.getByText("3 / 4")).toBeVisible();
            // Only the part that is switched off goes: cardio and health with their modules, weight with Sensitive numbers.
            const optional = [p.getByRole("heading", { name: "Cardio" }), p.getByRole("heading", { name: "Health" }), p.getByText("Sleep per night"), p.getByText("80 kg", { exact: true })];
            for (const part of optional) await (allOff ? expect(part).toHaveCount(0) : expect(part.first()).toBeVisible());
        });
    });

    test("/review/week (dark)", async ({ page }, info) => {
        await page.addInitScript(() => localStorage.setItem("theme", "dark"));
        await checkPage(page, "/review/week", info, async p => {
            await expect(p.locator("html")).toHaveClass(/dark/);
            await expect(p.getByRole("heading", { name: "Personal records" })).toBeVisible();
        });
    });

    test("/review/week (no data)", async ({ page }, info) => {
        await page.route(url => url.pathname.endsWith("/api/review/period"), route => {
            const q = new URL(route.request().url()).searchParams;
            const empty = { sessions: 0, activeDays: 0, sets: 0, volumeKg: 0, setsByMuscleGroup: [], cardio: { sessions: 0, distanceKm: 0, durationMinutes: 0 },
                health: { avgSleepMinutes: null, avgRestingHr: null, avgSteps: null, weightKg: null, weightChangeKg: null } };
            return route.fulfill({ json: { from: q.get("from"), to: q.get("to"), days: 7, current: empty, previous: empty, average: empty, averagePeriods: 0, prs: [], goal: null } });
        });
        await checkPage(page, "/review/week", info, async p => {
            await expect(p.getByText("No strength sets this week.")).toBeVisible();
            await expect(p.getByText("No new records this week.")).toBeVisible();
        });
    });

    // Going back loads the weeks before; the next arrow only works until this week.
    test("/review/week (navigate weeks)", async ({ page }, info) => {
        await checkPage(page, "/review/week", info, async p => {
            await expect(p.getByRole("button", { name: "Next week" })).toBeDisabled();
            await p.getByRole("button", { name: "Previous week" }).click();
            await expect(p).toHaveURL(/\/review\/week\/\d{4}-W\d{2}$/);
            await expect(p.locator(".header-subtitle")).toContainText("Last week");
            await expect(p.getByRole("heading", { name: "Sets per muscle group" })).toBeVisible();
            await p.getByRole("button", { name: "Previous week" }).click();
            await expect(p.locator(".header-subtitle")).not.toContainText("Last week");
            await expect(p.getByRole("button", { name: "Next week" })).toBeEnabled();
        });
    });
});

// The year in review (#84). The API answer is mocked so every section has something in it; the toggles then decide what shows.
const yearFor = (year: number) => ({
    year, current: metrics(10), previous: metrics(8), trainingMinutes: 3000,
    topExercises: [
        { exerciseId: "00000000-0000-0000-0000-000000000001", name: "Bench press", sessions: 90, sets: 300 },
        { exerciseId: "00000000-0000-0000-0000-000000000002", name: "Squat with a very long exercise name that needs an ellipsis", sessions: 60, sets: 200 },
    ],
    prs: [{ exerciseId: "00000000-0000-0000-0000-000000000001", exerciseName: "Bench press", weightKg: 100, previousBestKg: 95, date: `${year}-03-10` }],
    longestStreak: { days: 9, from: `${year}-04-10`, to: `${year}-04-18` },
    bestMonth: { month: 3, sessions: 14, volumeKg: 40000 },
    sessionsByMonth: [8, 9, 14, 10, 10, 9, 8, 9, 11, 10, 10, 12],
    activeDays: [`${year}-01-05`, `${year}-03-10`, `${year}-03-11`, `${year}-12-31`].map((date, i) => ({ date, sessions: i + 1 })),
    goal: { weeklyActiveDays: 4, periodTarget: 208, activeDays: 100, reached: false },
    goalWeeks: { weeklyActiveDays: 4, weeks: 51, weeksReached: 37 },
});

test.describe("year in review", () => {
    test.beforeEach(async ({ page }) => {
        await page.route(url => /\/api\/review\/year\/\d+$/.test(url.pathname), route =>
            route.fulfill({ json: yearFor(Number(new URL(route.request().url()).pathname.split("/").pop())) }));
    });

    test("/year/2025 (all sections)", async ({ page }, info) => {
        const allOff = info.project.name.endsWith("-all-off");
        await checkPage(page, "/year/2025", info, async p => {
            await expect(p.getByRole("heading", { name: "2025 in review" })).toBeVisible();
            await expect(p.getByRole("heading", { name: "Your year, day by day" })).toBeVisible();
            await expect(p.getByRole("heading", { name: "Top exercises" })).toBeVisible();
            await expect(p.getByRole("heading", { name: "Personal records" })).toBeVisible();
            await expect(p.getByText("9 days in a row")).toBeVisible();
            // Only the part that is switched off goes: distance with cardio, sleep with health data, goal weeks with goals, weight with Sensitive numbers.
            const optional = [p.getByText("Distance", { exact: true }), p.getByText("Sleep per night"), p.getByText("37 of 51"), p.getByText("80 kg", { exact: true })];
            for (const part of optional) await (allOff ? expect(part).toHaveCount(0) : expect(part.first()).toBeVisible());
        });
    });

    test("/year/2025 (dark)", async ({ page }, info) => {
        await page.addInitScript(() => localStorage.setItem("theme", "dark"));
        await checkPage(page, "/year/2025", info, async p => {
            await expect(p.locator("html")).toHaveClass(/dark/);
            await expect(p.getByRole("heading", { name: "Month by month" })).toBeVisible();
        });
    });

    test("/year/2025 (no data)", async ({ page }, info) => {
        await page.route(url => /\/api\/review\/year\/\d+$/.test(url.pathname), route => {
            const empty = { sessions: 0, activeDays: 0, sets: 0, volumeKg: 0, setsByMuscleGroup: [], cardio: { sessions: 0, distanceKm: 0, durationMinutes: 0 },
                health: { avgSleepMinutes: null, avgRestingHr: null, avgSteps: null, weightKg: null, weightChangeKg: null } };
            return route.fulfill({ json: { year: 2025, current: empty, previous: empty, trainingMinutes: 0, topExercises: [], prs: [], longestStreak: { days: 0, from: null, to: null },
                bestMonth: null, sessionsByMonth: Array(12).fill(0), activeDays: [], goal: null, goalWeeks: null } });
        });
        await checkPage(page, "/year/2025", info, async p => {
            await expect(p.getByText("Nothing logged in 2025")).toBeVisible();
        });
    });

    // The picture is made in the browser from the totals only; saving it downloads a PNG.
    test("/year/2025 (save image)", async ({ page }, info) => {
        await checkPage(page, "/year/2025", info, async p => {
            const download = p.waitForEvent("download");
            await p.getByRole("button", { name: "Save image" }).click();
            const file = await download;
            expect(file.suggestedFilename()).toBe("bloom-2025.png");
            const bytes = await (await import("node:fs/promises")).readFile(await file.path());
            expect([...bytes.subarray(0, 4)]).toEqual([0x89, 0x50, 0x4e, 0x47]);
            await expect(p.getByText("Image saved.")).toBeVisible();
        });
    });

    test("/year/2025 (navigate years)", async ({ page }, info) => {
        await checkPage(page, "/year/2025", info, async p => {
            await p.getByRole("button", { name: "Previous year" }).click();
            await expect(p).toHaveURL(/\/year\/2024$/);
            await expect(p.getByRole("heading", { name: "2024 in review" })).toBeVisible();
        });
    });
});

// Supersets and circuits (#75). The API answers are mocked with a superset (A1 curl, A2 pushdown) between normal exercises,
// built from three real exercises of the catalogue so names and types are right.
test.describe("supersets", () => {
    async function threeExercises(page: Page) {
        const res = await page.request.get(`${API_URL}/api/exercises`);
        const strength = ((await res.json()) as { id: string; type: string }[]).filter(e => e.type === "Strength").slice(0, 3);
        expect(strength.length).toBe(3);
        return strength.map(e => e.id);
    }
    const strengthSet = (order: number) => ({ type: "Strength", order, reps: 10, weight: 20, weightUnit: "Kg", rir: null, duration: null, distance: null, distanceUnit: null, marker: null });
    const plannedSet = (order: number) => ({ type: "Strength", order, reps: 10, duration: null, distance: null, distanceUnit: null });
    /** Prepends `extra` to the list the API answers with, so the real user's data stays around it. */
    async function prepend(page: Page, path: string, extra: unknown) {
        await page.route(url => url.pathname.endsWith(path), async route => {
            if (route.request().method() !== "GET") return route.continue();
            const list = (await (await route.fetch()).json()) as unknown[];
            return route.fulfill({ json: [extra, ...list] });
        });
    }

    test("/templates (link two exercises as a superset)", async ({ page }, info) => {
        const [squat, curl, pushdown] = await threeExercises(page);
        await prepend(page, "/api/templates", {
            id: "00000000-0000-0000-0000-0000000000a1", userId: "00000000-0000-0000-0000-000000000001", name: "E2E superset template",
            exercises: [squat, curl, pushdown].map((exerciseId, i) => ({ exerciseId, order: i + 1, note: null, gear: [], group: null, sets: [plannedSet(1), plannedSet(2)] })),
        });
        await checkPage(page, "/templates", info, async p => {
            await p.locator(".sidebar-card", { hasText: "E2E superset template" }).click();
            await expect(p.locator(".exercise-group-label")).toHaveCount(0);

            // Link the 2nd and 3rd exercise: they read A1 / A2 and share the coloured line.
            await p.locator(".exercise-card").nth(1).getByRole("button", { name: "Superset with next" }).click();
            await expect(p.locator(".exercise-group-label")).toHaveText(["A1", "A2"]);
            await expect(p.locator(".exercise-card.in-group")).toHaveCount(2);
            await expect(p.locator(".exercise-card").nth(0).locator(".exercise-group-label")).toHaveCount(0);
            await expect(p.getByRole("button", { name: "Save changes" }).first()).toBeEnabled();

            // The exercise above can join too (a circuit), and unlinking makes everything normal again.
            await p.locator(".exercise-card").nth(0).getByRole("button", { name: "Superset with next" }).click();
            await expect(p.locator(".exercise-group-label")).toHaveText(["A1", "A2", "A3"]);
            await p.locator(".exercise-card").nth(1).getByRole("button", { name: "Unlink" }).click();
            await expect(p.locator(".exercise-group-label")).toHaveCount(0);
            await p.locator(".exercise-card").nth(1).getByRole("button", { name: "Superset with next" }).click();
            await expect(p.locator(".exercise-group-label")).toHaveText(["A1", "A2"]);
        });
    });

    test("/logbook (superset: finishing A1 set 1 moves to A2 set 1)", async ({ page }, info) => {
        const [squat, curl, pushdown] = await threeExercises(page);
        const exercise = (exerciseId: string, order: number, group: { letter: string; position: number } | null) =>
            ({ exerciseId, order, gpxData: null, note: null, gear: [], group, sets: [strengthSet(1), strengthSet(2)] });
        await prepend(page, "/api/logs", {
            id: "00000000-0000-0000-0000-0000000000b1", userId: "00000000-0000-0000-0000-000000000001", name: "E2E superset log",
            loggedAt: new Date(Date.now() + 3_600_000).toISOString(), note: null, sessionRpe: null,
            exercises: [exercise(squat, 1, null), exercise(curl, 2, { letter: "A", position: 1 }), exercise(pushdown, 3, { letter: "A", position: 2 })],
        });
        await checkPage(page, "/logbook", info, async p => {
            await p.locator(".sidebar-card", { hasText: "E2E superset log" }).click();
            const a1 = p.locator('.exercise-card[data-group="A"][data-group-position="1"]');
            const a2 = p.locator('.exercise-card[data-group="A"][data-group-position="2"]');
            await expect(a1.locator(".exercise-group-label")).toHaveText("A1");
            await expect(a2.locator(".exercise-group-label")).toHaveText("A2");
            const firstCell = (card: typeof a1, set: number) => card.locator(".set-row").nth(set).locator("input").first();
            const lastCell = (card: typeof a1, set: number) => card.locator(".set-row").nth(set).locator("input").last();

            // Enter on the last cell of A1 set 1 -> A2 set 1 -> A1 set 2 -> A2 set 2. Rest comes after the round.
            await lastCell(a1, 0).focus();
            await p.keyboard.press("Enter");
            await expect(firstCell(a2, 0)).toBeFocused();
            await lastCell(a2, 0).focus();
            await p.keyboard.press("Enter");
            await expect(firstCell(a1, 1)).toBeFocused();
            await lastCell(a1, 1).focus();
            await p.keyboard.press("Enter");
            await expect(firstCell(a2, 1)).toBeFocused();

            // A normal exercise keeps walking down its own sets.
            const normal = p.locator(".exercise-card:not(.in-group)").first();
            await lastCell(normal, 0).focus();
            await p.keyboard.press("Enter");
            await expect(firstCell(normal, 1)).toBeFocused();

            // The compact view shows the labels with the same coloured line.
            await p.getByRole("button", { name: "Compact view" }).click();
            await expect(p.locator(".log-read-item[data-group-color] .log-read-index")).toHaveText(["A1", "A2"]);
        });
    });
});

// Quick-log: one line of notation, previewed, then added as an exercise with its sets.
test.describe("quick-log", () => {
    test("/logbook (type 'bench 3x8 80', see the preview, add it)", async ({ page }, info) => {
        const res = await page.request.get(`${API_URL}/api/exercises`);
        const bench = ((await res.json()) as { id: string; name: string }[]).find(e => e.name === "Bench Press");
        expect(bench, "seeded Bench Press").toBeTruthy();
        await page.route(url => url.pathname.endsWith("/api/logs"), async route => {
            if (route.request().method() !== "GET") return route.continue();
            const list = (await (await route.fetch()).json()) as unknown[];
            return route.fulfill({ json: [{
                id: "00000000-0000-0000-0000-0000000000c1", userId: "00000000-0000-0000-0000-000000000001", name: "E2E quick-log",
                loggedAt: new Date(Date.now() + 3_600_000).toISOString(), note: null, sessionRpe: null, exercises: [],
            }, ...list] });
        });
        await checkPage(page, "/logbook", info, async p => {
            await p.locator(".sidebar-card", { hasText: "E2E quick-log" }).click();
            const field = p.getByRole("textbox", { name: "Quick-log" });
            if (info.project.name.endsWith("-all-off")) {
                // Switched off: hidden, nothing to type into.
                await expect(field).toHaveCount(0);
                return;
            }
            await field.fill("bench 3x8 80");
            const preview = p.locator(".quicklog-preview");
            await expect(preview.locator(".quicklog-exercise")).toHaveText("Bench Press");
            await expect(preview.locator(".quicklog-sets li")).toHaveText("3 sets: 8 reps × 80 kg");

            // Text it cannot read is pointed at, and nothing is added.
            await field.fill("bench 3x8 80 banana");
            await field.press("Enter");
            await expect(p.locator(".quicklog-unknown")).toHaveText("banana");
            await expect(p.locator(".exercise-card")).toHaveCount(0);

            // Fixed: Enter adds the exercise with 3 sets of 8 x 80 and clears the field.
            await field.fill("bench 3x8 80");
            await field.press("Enter");
            await expect(p.locator(".exercise-card")).toHaveCount(1);
            await expect(p.locator(".exercise-card .set-row")).toHaveCount(3);
            await expect(field).toHaveValue("");
        });
    });
});

// Offline logging (#74). The app is already loaded when the connection drops (the e2e suite has no service worker), so
// these tests cover what Bloom itself does: a session from a template is saved on the device, syncs once when the
// connection is back, a retry the server already has creates no duplicate, and last time's values survive a cold start.
test.describe("offline logging", () => {
    const needsSeed = (info: TestInfo) => test.skip(info.project.name.endsWith("-all-off"), "needs the seeded history and templates");

    const apiLogs = (page: Page) => page.context().request.get(`${API_URL}/api/logs`).then(r => r.json() as Promise<{ id: string; name: string }[]>);

    /** The cache the offline start reads (exercises, templates, past logs) is written a moment after sign-in. */
    async function waitForOfflineCache(page: Page) {
        await expect.poll(() => page.evaluate(() => new Promise<string[]>(resolve => {
            const open = indexedDB.open("bloom-offline");
            open.onerror = () => resolve([]);
            open.onsuccess = () => {
                const db = open.result;
                if (!db.objectStoreNames.contains("cache")) return resolve([]);
                const keys = db.transaction("cache").objectStore("cache").getAllKeys();
                keys.onsuccess = () => resolve(keys.result.map(String).sort());
                keys.onerror = () => resolve([]);
            };
        })), { timeout: 20_000 }).toEqual(expect.arrayContaining(["exercises", "logs", "templates"]));
    }

    /** The sync badge on the open log (not the toast, which repeats the workout's name). */
    const syncBadge = (page: Page, text: string) => page.locator(".log-detail-meta .sync-badge").getByText(text, { exact: true });

    async function startFromTemplate(page: Page, name: string) {
        await page.keyboard.press("Control+k");
        await page.getByRole("button", { name: /^Push\b/ }).click();
        await page.getByRole("textbox", { name: "Workout name" }).fill(name);
        // Long ago, so these sessions never change the dashboard and insights numbers other tests look at in parallel.
        await page.getByLabel("Workout date").fill("2019-03-04");
    }

    /** What the grey placeholders of the first set of the first exercise show. */
    const firstSetPlaceholders = (page: Page) => page.evaluate(() => {
        const row = document.querySelector(".set-row");
        return [...(row?.querySelectorAll("input") ?? [])].map(i => i.placeholder);
    });

    /** Types reps and weight into every set that is still empty, like logging a session. */
    async function logSets(page: Page) {
        const reps = page.locator('.set-row input[aria-label$=", reps"]');
        const weights = page.locator('.set-row input[aria-label$=", weight in kg"]');
        for (let i = 0; i < await reps.count(); i++) {
            await reps.nth(i).fill("8");
            await weights.nth(i).fill("60");
        }
    }

    // The shortcut, because the Save button is in a sticky bar on some viewports and in the header on others.
    async function save(page: Page) {
        await page.keyboard.press("Control+s");
    }

    /** Deletes what a test logged. A session still waiting in the outbox is sent first, so it can't appear after the clean-up. */
    async function cleanUp(page: Page, name: string) {
        await expect.poll(async () => (await apiLogs(page)).some(l => l.name === name), { timeout: 15_000 }).toBe(true).catch(() => {});
        for (const log of (await apiLogs(page)).filter(l => l.name === name))
            await page.context().request.delete(`${API_URL}/api/logs/${log.id}`);
    }

    test("/logbook (offline: saved on device)", async ({ page, context }, info) => {
        needsSeed(info);
        const name = `Offline ${info.project.name} ${Date.now()}`;
        try {
            await checkPage(page, "/logbook", info, async p => {
                await waitForOfflineCache(p);
                await context.setOffline(true);
                await startFromTemplate(p, name);
                await logSets(p);
                await save(p);
                await expect(syncBadge(p, "Saved on device")).toBeVisible();
            });
            expect((await apiLogs(page)).filter(l => l.name === name)).toHaveLength(0);
        } finally {
            await context.setOffline(false);
            await cleanUp(page, name);
        }
    });

    test("/logbook (offline: synced)", async ({ page, context }, info) => {
        needsSeed(info);
        const name = `Replayed ${info.project.name} ${Date.now()}`;
        try {
            await checkPage(page, "/logbook", info, async p => {
                await waitForOfflineCache(p);
                await context.setOffline(true);
                await startFromTemplate(p, name);
                await logSets(p);
                await save(p);
                await expect(syncBadge(p, "Saved on device")).toBeVisible();
                await context.setOffline(false);
                await expect(syncBadge(p, "Synced")).toBeVisible({ timeout: 15_000 });
            });
            expect((await apiLogs(page)).filter(l => l.name === name)).toHaveLength(1);
        } finally {
            await context.setOffline(false);
            await cleanUp(page, name);
        }
    });

    // The server got the request but the answer was lost: the replay must not log the session twice.
    test("/logbook (retried sync does not duplicate)", async ({ page }, info) => {
        needsSeed(info);
        const name = `Retried ${info.project.name} ${Date.now()}`;
        let created = 0;
        try {
            await page.goto("/logbook");
            await settle(page);
            await waitForOfflineCache(page);
            await page.route(url => url.pathname.endsWith("/api/logs"), async (route, request) => {
                if (request.method() !== "POST") return route.fallback();
                await route.fetch();   // the server saves it...
                created++;
                await route.abort("connectionreset");   // ...but the browser never hears about it
            });
            await startFromTemplate(page, name);
            await logSets(page);
            await save(page);
            await expect(syncBadge(page, "Saved on device")).toBeVisible();
            expect((await apiLogs(page)).filter(l => l.name === name)).toHaveLength(1);

            await page.unrouteAll({ behavior: "ignoreErrors" });
            await page.evaluate(() => window.dispatchEvent(new Event("online")));
            await expect(syncBadge(page, "Synced")).toBeVisible({ timeout: 15_000 });

            expect(created).toBe(1);
            expect((await apiLogs(page)).filter(l => l.name === name)).toHaveLength(1);
        } finally {
            await cleanUp(page, name);
        }
    });

    // After a refresh with no connection the logbook, templates and exercises come from the device.
    test("/logbook (offline: last session as placeholders)", async ({ page }, info) => {
        needsSeed(info);
        await page.goto("/logbook");
        await settle(page);
        await waitForOfflineCache(page);
        await page.keyboard.press("Control+k");
        await page.getByRole("button", { name: /^Push\b/ }).click();
        await expect(page.locator(".set-row").first()).toBeVisible();
        const online = await firstSetPlaceholders(page);
        expect(online.some(p => /\d/.test(p)), "the seeded history should give placeholders").toBe(true);

        // Nothing from the API gets through any more; the app itself still loads.
        await page.route(url => url.pathname.startsWith("/api/"), route => route.abort("internetdisconnected"));
        await page.reload();
        await settle(page);   // the logbook has read the cached history (the unsaved draft above is simply replaced)
        await startFromTemplate(page, "Offline placeholders");

        await expect(page.locator(".set-row").first()).toBeVisible();
        expect(await firstSetPlaceholders(page)).toEqual(online);
    });
});

// The activity page: summary, map, synced charts, splits. The API is mocked with a synthetic run, and the
// map tiles are blocked so the page never waits for the network.
test.describe("activity page", () => {
    const path = `/activities/${ACTIVITY_ID}`;
    const mock = async (page: Page, hr = true, zones = false) => {
        await page.route(url => url.pathname.endsWith(`/routes/${ACTIVITY_ID}/streams`), route => route.fulfill({ json: streamsFixture({ hr, zones }) }));
        await page.route(url => url.pathname.endsWith(`/routes/${ACTIVITY_ID}/best-efforts`), route => route.fulfill({ json: bestEffortsFixture() }));
        await page.route(url => url.hostname.endsWith("tile.openstreetmap.org"), route => route.abort());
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
            await expect(p.getByRole("button", { name: "Time" })).toBeVisible();
            // No zones set: a prompt that links to the profile, no table.
            await expect(p.getByTestId("zones-prompt").getByRole("link", { name: "Set up heart-rate zones" })).toHaveAttribute("href", "/profile/zones");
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
            // The zones also show as bands behind the heart-rate chart.
            await expect(p.locator('[data-chart="hr"] .activity-band')).not.toHaveCount(0);
            await expect(p.locator('[data-chart="pace"] .activity-band')).toHaveCount(0);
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

    test("route colouring: the picker, the legend, and metrics without data are disabled", async ({ page }, info) => {
        test.skip(allOff(info), "the page is hidden with the module off");
        await mock(page);
        await page.goto(path);
        await settle(page);
        const picker = page.getByRole("group", { name: "Colour the route by" });
        await expect(picker.getByRole("button", { name: "Pace" })).toHaveAttribute("aria-pressed", "true");
        await expect(picker.getByRole("button", { name: "Power" })).toBeDisabled();
        await expect(picker.getByRole("button", { name: "Heart rate" })).toBeEnabled();
        await picker.getByRole("button", { name: "Heart rate" }).click();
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
        await page.getByRole("group", { name: "Colour the route by" }).getByRole("button", { name: "Heart rate" }).click();
        const legend = page.getByTestId("route-legend");
        await expect(legend.locator(".route-legend-swatch")).toHaveCount(5);
        await expect(legend).toContainText("Maximum");
    });

    test("route colouring: no heart rate disables that option", async ({ page }, info) => {
        test.skip(allOff(info), "the page is hidden with the module off");
        await mock(page, false);
        await page.goto(path);
        await settle(page);
        await expect(page.getByRole("group", { name: "Colour the route by" }).getByRole("button", { name: "Heart rate" })).toBeDisabled();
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
        await expect(page.getByRole("button", { name: "Distance" })).toHaveAttribute("aria-pressed", "true");
        await page.getByRole("button", { name: "Time" }).click();
        await expect(page.getByRole("button", { name: "Time" })).toHaveAttribute("aria-pressed", "true");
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
        const km = Number((await page.getByTestId("selection-stats").locator(".activity-stat", { hasText: "Distance" }).locator("dd").innerText()).replace(/[^\d.]/g, ""));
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
        const km = Number((await card.locator(".activity-stat", { hasText: "Distance" }).locator("dd").innerText()).replace(/[^\d.]/g, ""));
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
        await expect(card.locator(".activity-stat", { hasText: "Distance" })).toContainText(/0\.9\d|1\.0\d/);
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
});

// Heart-rate zones in the profile (#51). The zones endpoint is mocked, so the suite never writes to the database.
test.describe("heart-rate zones settings", () => {
    const allOff = (info: TestInfo) => info.project.name.endsWith("-all-off");
    const mock = async (page: Page) => {
        const saved: unknown[] = [];
        await page.route(url => url.pathname.endsWith("/users/me/heart-rate-zones"), async route => {
            const request = route.request();
            if (request.method() === "PUT") {
                const body = request.postDataJSON();
                saved.push(body);
                return route.fulfill({ json: { zones: { ...body, upperBounds: body.upperBounds ?? [114, 133, 152, 171] } } });
            }
            return route.fulfill({ json: { zones: null, suggestion: { maxHr: 178, restingHr: 52 } } });
        });
        return saved;
    };

    test("/profile/zones (prefilled from data, saved with calculated bounds)", async ({ page }, info) => {
        test.skip(allOff(info), "the section is hidden with the module off");
        const saved = await mock(page);
        await checkPage(page, "/profile/zones", info, async p => {
            const max = p.getByLabel("Max heart rate (bpm)");
            await expect(max).toHaveValue("178");   // the highest heart rate in the user's activities
            await expect(p.getByTestId("zone-range-1")).toHaveText("≤ 107");

            await max.fill("190");
            await expect(p.getByTestId("zone-range-1")).toHaveText("≤ 114");
            await expect(p.getByTestId("zone-range-2")).toHaveText("115–133");
            await expect(p.getByTestId("zone-range-3")).toHaveText("134–152");
            await expect(p.getByTestId("zone-range-4")).toHaveText("153–171");
            await expect(p.getByTestId("zone-range-5")).toHaveText("≥ 172");

            await p.getByRole("button", { name: "Save zones" }).click();
            await expect(p.locator(".profile-success-banner")).toContainText("recounted");
            expect(saved).toEqual([{ method: "MaxHr", maxHr: 190, restingHr: null, lthr: null, upperBounds: null }]);
        });
    });

    test("editing a bound sends the bounds, a bad bound blocks saving", async ({ page }, info) => {
        test.skip(allOff(info), "the section is hidden with the module off");
        const saved = await mock(page);
        await page.goto("/profile/zones");
        await settle(page);
        await page.getByLabel("Zone 2 upper bound in bpm").fill("100");
        await expect(page.getByRole("alert")).toContainText("above the previous");
        await expect(page.getByRole("button", { name: "Save zones" })).toBeDisabled();
        await page.getByLabel("Zone 2 upper bound in bpm").fill("130");
        await page.getByRole("button", { name: "Save zones" }).click();
        await expect(page.locator(".profile-success-banner")).toBeVisible();
        expect(saved).toEqual([{ method: "MaxHr", maxHr: 178, restingHr: null, lthr: null, upperBounds: [107, 130, 142, 160] }]);
    });

    test("the other methods ask for their own figures", async ({ page }, info) => {
        test.skip(allOff(info), "the section is hidden with the module off");
        await mock(page);
        await page.goto("/profile/zones");
        await settle(page);
        await page.getByRole("radio", { name: "Heart-rate reserve" }).click();
        await expect(page.getByLabel("Resting heart rate (bpm)")).toHaveValue("52");
        await expect(page.getByTestId("zone-range-1")).toHaveText("≤ 128");   // 52 + 60 % of (178 - 52)
        await page.getByRole("radio", { name: /threshold/ }).click();
        await expect(page.getByLabel("Threshold heart rate (bpm)")).toHaveValue("");
        await expect(page.getByLabel("Max heart rate (bpm)")).toHaveCount(0);
        await page.getByLabel("Threshold heart rate (bpm)").fill("170");
        await expect(page.getByTestId("zone-range-1")).toHaveText("≤ 145");
    });

    test("with the module off the section says so", async ({ page }, info) => {
        test.skip(!allOff(info), "needs a user with Cardio & routes off");
        await page.goto("/profile/zones");
        await settle(page);
        await expect(page.getByText("Cardio & routes is turned off")).toBeVisible();
        // The rail doesn't offer it from any other settings screen.
        await page.goto("/profile");
        await settle(page);
        await expect(page.getByRole("link", { name: "Heart-rate zones" })).toHaveCount(0);
    });
});

// The route explorer (#56). The polylines endpoint is mocked with generated routes, and map tiles are blocked so
// the page never waits for the network.
test.describe("route explorer", () => {
    const allOff = (info: TestInfo) => info.project.name.endsWith("-all-off");
    const phoneWide = (page: Page) => page.viewportSize()!.width <= 768;
    const mock = async (page: Page, routes: FixtureRoute[]) => {
        await page.route(url => url.pathname.endsWith("/api/routes/polylines"), route => route.fulfill({ json: { routes } }));
        await page.route(url => url.pathname.endsWith(`/routes/${ACTIVITY_ID}/streams`), route => route.fulfill({ json: streamsFixture() }));
        await page.route(url => url.hostname.endsWith("tile.openstreetmap.org"), route => route.abort());
    };

    test("/insights/routes (300 activities render in under 2 s)", async ({ page }, info) => {
        const routes = manyRoutes(300);
        await mock(page, routes);
        const polylineCalls: string[] = [];
        page.on("request", r => { if (r.url().includes("/routes/polylines")) polylineCalls.push(r.url()); });
        await checkPage(page, "/insights/routes", info, async p => {
            if (allOff(info)) {
                await expect(p.getByText("Route explorer is turned off")).toBeVisible();
                expect(polylineCalls, "module off: nothing is fetched").toEqual([]);
                return;
            }
            const body = p.locator(".rx-body");
            await expect(body).toHaveAttribute("data-routes", "300");
            await expect(body).toHaveAttribute("data-render-ms", /\d+/);
            expect(Number(await body.getAttribute("data-render-ms")), "canvas draw time (ms)").toBeLessThan(2000);
            await expect(p.getByRole("region", { name: "Route map" })).toBeVisible();
        });
    });

    test("/insights/routes (dark)", async ({ page }, info) => {
        test.skip(allOff(info), "the page is hidden with the module off");
        await mock(page, manyRoutes(300));
        await page.addInitScript(() => localStorage.setItem("theme", "dark"));
        await checkPage(page, "/insights/routes", info, async p => {
            await expect(p.locator("html")).toHaveClass(/dark/);
            await expect(p.locator(".rx-body")).toHaveAttribute("data-render-ms", /\d+/);
        });
    });

    test("/insights/routes (no routes)", async ({ page }, info) => {
        test.skip(allOff(info), "the page is hidden with the module off");
        await mock(page, []);
        await checkPage(page, "/insights/routes", info, async p => {
            await expect(p.getByText("No routes yet.")).toBeVisible();
        });
    });

    test("filtering on Run, 2026 updates the map and the counts", async ({ page }, info) => {
        test.skip(allOff(info), "the page is hidden with the module off");
        const routes = manyRoutes(300);
        await mock(page, routes);
        await page.goto("/insights/routes");
        await settle(page);
        await expect(page.locator(".rx-body")).toHaveAttribute("data-routes", "300");
        if (phoneWide(page)) await page.getByRole("button", { name: "Filters and areas" }).click();
        await page.getByLabel("Sport").selectOption("Run");
        await page.getByLabel("Period").selectOption("2026");
        await expect(page.locator(".rx-body")).toHaveAttribute("data-routes", String(countWhere(routes, "Run", "2026")));
        await page.getByRole("button", { name: "Reset filters" }).click();
        await expect(page.locator(".rx-body")).toHaveAttribute("data-routes", "300");
    });

    test("clicking where routes overlap lists every activity there, and one opens", async ({ page }, info) => {
        test.skip(allOff(info), "the page is hidden with the module off");
        await mock(page, overlappingRoutes());
        await page.goto("/insights/routes");
        await settle(page);
        await expect(page.locator(".rx-body")).toHaveAttribute("data-render-ms", /\d+/);
        const box = (await page.getByRole("region", { name: "Route map" }).boundingBox())!;
        await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);

        const list = page.getByRole("list", { name: "Activities at this spot" });
        await expect(list.getByRole("listitem")).toHaveCount(4);

        const first = list.getByRole("listitem").first();
        await first.getByRole("button").click();
        await expect(first.getByRole("button")).toHaveAttribute("aria-pressed", "true");

        await first.getByRole("link").click();
        await expect(page).toHaveURL(new RegExp(`/activities/${ACTIVITY_ID}$`));
        await expect(page.locator(".activity-summary")).toBeVisible();
    });

    test("filters and the activity list are reachable by keyboard", async ({ page }, info) => {
        test.skip(allOff(info) || phoneWide(page), "wide screens only: phones use the bottom sheet (next test)");
        await mock(page, manyRoutes(300));
        await page.goto("/insights/routes");
        await settle(page);
        await expect(page.locator(".rx-body")).toHaveAttribute("data-routes", "300");

        await page.getByLabel("Sport").focus();
        await page.keyboard.type("Ride");           // type-ahead on the focused select
        await expect(page.locator(".rx-body")).not.toHaveAttribute("data-routes", "300");

        const item = page.locator(".rx-item-main").first();
        await item.focus();
        await page.keyboard.press("Enter");
        await expect(item).toHaveAttribute("aria-pressed", "true");
        await page.keyboard.press("Tab");
        await expect(page.locator(".rx-item-open").first()).toBeFocused();
    });

    test("on a phone the filters are a bottom sheet and the map keeps its room", async ({ page }, info) => {
        test.skip(allOff(info) || !phoneWide(page), "phones and narrow tablets only");
        const routes = manyRoutes(300);
        await mock(page, routes);
        await page.goto("/insights/routes");
        await settle(page);
        await expect(page.locator(".rx-body")).toHaveAttribute("data-routes", "300");
        const map = (await page.getByRole("region", { name: "Route map" }).boundingBox())!;
        expect(map.height, "map height").toBeGreaterThan(page.viewportSize()!.height * 0.45);
        expect(map.width, "map width").toBeGreaterThan(page.viewportSize()!.width * 0.95);

        await page.getByRole("button", { name: "Filters and areas" }).click();
        const sheet = page.getByRole("dialog");
        await expect(sheet).toBeVisible();
        await sheet.getByLabel("Sport").selectOption("Ride");
        await sheet.getByRole("button", { name: /^Show \d+ activit/ }).click();
        await expect(sheet).toHaveCount(0);
        await expect(page.locator(".rx-body")).toHaveAttribute("data-routes", String(routes.filter(r => r.sport === "Ride").length));
    });
});

// #105: on a desktop window shorter than the sidebar, the sidebar scrolls instead of cutting off its last links.
test.describe("sidebar on a short window", () => {
    test("/dashboard (short window)", async ({ page }, info) => {
        const width = info.project.use.viewport?.width ?? 0;
        test.skip(width <= 768, "the sidebar is the bottom nav at 768px and below");
        await page.setViewportSize({ width, height: 400 });
        await checkPage(page, "/dashboard", info, async p => {
            const sidebar = p.locator("aside.sidebar");
            const overflows = await sidebar.evaluate(el => el.scrollHeight > el.clientHeight);
            expect(overflows, "the sidebar should be taller than this window").toBe(true);
            await expect(sidebar).toHaveCSS("overflow-y", "auto");

            const logout = p.getByRole("button", { name: "Log out" });
            await expect(logout).not.toBeInViewport();
            await sidebar.evaluate(el => el.scrollTo({ top: el.scrollHeight }));
            await expect(logout).toBeInViewport();
            await expect(p.getByRole("link", { name: "1RM Calculator" })).toBeVisible();
        });
    });
});

// #108: the add-food dialog searches your foods and Open Food Facts. The e2e API runs with Open Food Facts off (no
// live calls), so the search answer is supplied here: one complete product and one without calories.
test.describe("food search", () => {
    const searchAnswer = {
        foods: [],
        products: [
            { barcode: "3329770077003", name: "Skyr nature 0%", brand: "Yoplait", complete: true,
              per100G: { kcal: 57, proteinG: 9.5, carbsG: 3.6, fatG: 0.5, fibreG: 0 }, servings: [{ name: "serving", grams: 150 }] },
            { barcode: "6111246721261", name: "Skyr drink with a rather long product name from the database", brand: null, complete: false,
              per100G: { kcal: null, proteinG: 7.3, carbsG: 6.1, fatG: 12, fibreG: null }, servings: [] },
        ],
        onlineUnavailable: false,
    };

    async function openSearch(page: Page) {
        await page.route(url => url.pathname.endsWith("/api/food/search"),
            route => route.fulfill({ json: searchAnswer }));
        await page.getByRole("button", { name: "Add food" }).click();
        await page.getByRole("searchbox", { name: "Search foods or type a barcode" }).fill("skyr");
        await expect(page.getByRole("button", { name: /Skyr nature 0%/ })).toBeVisible();
    }

    test("/food (search: own foods and Open Food Facts, no camera)", async ({ page }, info) => {
        test.skip(info.project.name.endsWith("-all-off"), "nutrition is off for this user");
        await checkPage(page, "/food", info, async p => {
            await openSearch(p);
            await expect(p.getByRole("heading", { name: "Open Food Facts" })).toBeVisible();
            await expect(p.getByText("values missing")).toBeVisible();
            // Headless Chromium has no BarcodeDetector: no camera button, the search field takes the number.
            await expect(p.getByRole("button", { name: "Scan" })).toHaveCount(0);
        });
    });

    test("/food (search: a product without calories asks for them)", async ({ page }, info) => {
        test.skip(info.project.name.endsWith("-all-off"), "nutrition is off for this user");
        await checkPage(page, "/food", info, async p => {
            await openSearch(p);
            await p.getByRole("button", { name: /Skyr drink/ }).click();
            await expect(p.getByText("Open Food Facts has no calories for this product. Fill in what's missing from the label.")).toBeVisible();
            await expect(p.getByRole("textbox", { name: /^Protein/ })).toHaveValue("7.3");
            await expect(p.getByRole("textbox", { name: /^Calories/ })).toHaveValue("");
        });
    });

    test("/food (search: Open Food Facts unavailable)", async ({ page }, info) => {
        test.skip(info.project.name.endsWith("-all-off"), "nutrition is off for this user");
        await checkPage(page, "/food", info, async p => {
            // The real e2e API: Open Food Facts is switched off there, like a service that is down.
            await p.getByRole("button", { name: "Add food" }).click();
            await p.getByRole("searchbox", { name: "Search foods or type a barcode" }).fill("skyr");
            await expect(p.getByText("Online search isn't available right now. Your own foods still work.")).toBeVisible();
        });
    });
});

// #109: the add-food sheet opens on what was eaten lately and the saved meals; the day, or entries picked from it, can
// be copied or saved as a meal. The answers are supplied here so the screenshots don't depend on what other tests logged.
test.describe("faster food logging", () => {
    const per100G = { kcal: 370, proteinG: 13, carbsG: 60, fatG: 7, fibreG: 10 };
    const oats = { id: "0193a000-0000-7000-8000-000000000001", name: "Rolled oats", brand: "Store brand", per100G,
        servings: [], source: "Manual", externalId: null, recipe: null };
    const recent = { foods: [
        { food: oats, grams: 200, servingName: null, servingCount: null, timesLogged: 3 },
        { food: { ...oats, id: "0193a000-0000-7000-8000-000000000002", name: "Semi-skimmed milk", brand: null,
            per100G: { kcal: 47, proteinG: 3.5, carbsG: 4.8, fatG: 1.5, fibreG: null } }, grams: 250, servingName: null, servingCount: null, timesLogged: 2 },
    ] };
    const savedMeals = { meals: [{ id: "0193a000-0000-7000-8000-0000000000aa", name: "Usual breakfast with a fairly long name", totals: { kcal: 857.5, proteinG: 34.8, carbsG: 132, fatG: 17.8, fibreG: 20 },
        items: [{ foodId: oats.id, name: oats.name, brand: oats.brand, grams: 200, servingName: null, servingCount: null, nutrients: { kcal: 740, proteinG: 26, carbsG: 120, fatG: 14, fibreG: 20 } }] }] };

    async function mockFood(page: Page, recentFoodsFirst = true) {
        await page.route(url => url.pathname.endsWith("/api/food/recent"), route => route.fulfill({ json: recent }));
        await page.route(url => url.pathname.endsWith("/api/food/saved-meals"),
            route => (route.request().method() === "GET" ? route.fulfill({ json: savedMeals }) : route.fallback()));
        if (!recentFoodsFirst) {
            await page.route(url => url.pathname.endsWith("/api/users/me/preferences"), async route => {
                if (route.request().method() !== "GET") return route.fallback();
                const response = await route.fetch();
                const json = await response.json();
                json.loggingAids.recentFoodsFirst = false;
                await route.fulfill({ response, json });
            });
        }
    }

    test("/food (add: recent foods first, with last time's amount)", async ({ page }, info) => {
        test.skip(info.project.name.endsWith("-all-off"), "nutrition is off for this user");
        await mockFood(page);
        await checkPage(page, "/food", info, async p => {
            await p.getByRole("button", { name: "Add food" }).click();
            const recentList = p.getByRole("region", { name: "Recent" });
            await expect(recentList.getByRole("button").first()).toContainText("Rolled oats");
            await expect(recentList.getByRole("button").first()).toContainText("200 g");
            await expect(p.getByRole("region", { name: "Saved meals" })).toContainText("Usual breakfast");
            await recentList.getByRole("button").first().click();
            await expect(p.getByRole("textbox", { name: "Amount" })).toHaveValue("200");
        });
    });

    test("/food (add: Recent foods first off opens on search)", async ({ page }, info) => {
        test.skip(info.project.name.endsWith("-all-off"), "nutrition is off for this user");
        await mockFood(page, false);
        await page.goto("/food");
        await settle(page);
        await page.getByRole("button", { name: "Add food" }).click();
        await expect(page.getByRole("searchbox", { name: "Search foods or type a barcode" })).toBeFocused();
        await expect(page.getByRole("region", { name: "Saved meals" })).toBeVisible();
        await expect(page.getByRole("region", { name: "Recent" })).toHaveCount(0);
    });

    test("/food (new recipe)", async ({ page }, info) => {
        test.skip(info.project.name.endsWith("-all-off"), "nutrition is off for this user");
        await page.route(url => url.pathname.endsWith("/api/food/foods"),
            route => (route.request().method() === "GET" ? route.fulfill({ json: [oats] }) : route.fallback()));
        await checkPage(page, "/food", info, async p => {
            await p.getByRole("button", { name: "Add food" }).click();
            await p.getByRole("button", { name: "New recipe" }).click();
            await p.getByRole("textbox", { name: "Name" }).fill("Overnight oats");
            await p.getByRole("searchbox", { name: "Add an ingredient from your foods" }).fill("oats");
            await p.getByRole("button", { name: /Rolled oats/ }).click();
            await p.getByRole("textbox", { name: "Grams of Rolled oats" }).fill("400");
            await p.getByRole("textbox", { name: /^Weight once cooked/ }).fill("1000");
            await p.getByRole("textbox", { name: /^Servings/ }).fill("4");
            await expect(p.locator(".food-preview")).toContainText("148");          // 1480 kcal over 1000 g
            await expect(p.locator(".food-preview")).toContainText("one serving is 250 g");
        });
    });

    test("/food (copy or save picked entries)", async ({ page }, info) => {
        test.skip(info.project.name.endsWith("-all-off"), "nutrition is off for this user");
        const entry = (id: string, name: string, grams: number) => ({
            id, clientId: null, name, brand: null, foodId: oats.id, grams, servingName: null, servingCount: null,
            nutrients: { kcal: grams * 3.7, proteinG: 13, carbsG: 60, fatG: 7, fibreG: null }, per100G,
        });
        await page.route(url => /\/api\/food\/days\/\d{4}-\d{2}-\d{2}$/.test(url.pathname), route => route.fulfill({ json: {
            date: "2026-12-05", status: "Complete", totals: { kcal: 1110, proteinG: 26, carbsG: 120, fatG: 14, fibreG: null },
            entries: [entry("0193a000-0000-7000-8000-0000000000e1", "Rolled oats", 200), entry("0193a000-0000-7000-8000-0000000000e2", "Rolled oats again", 100)],
        } }));
        await checkPage(page, "/food", info, async p => {
            await expect(p.getByRole("button", { name: "Copy or save the day" })).toBeVisible();
            await p.getByRole("button", { name: "Select" }).click();
            await p.getByRole("checkbox", { name: /Rolled oats again/ }).check();
            await expect(p.getByText("1 selected")).toBeVisible();
            await p.getByRole("button", { name: "Copy or save", exact: true }).click();
            const dialog = p.getByRole("dialog");
            await expect(dialog.getByLabel("Copy the entry to")).toHaveValue(/^\d{4}-\d{2}-\d{2}$/);
            await expect(dialog.getByRole("textbox", { name: "Save as a meal" })).toBeVisible();
        });
    });
});

// #110: the expenditure estimate on the Food page and the energy balance chart on Insights → Body. The answers are
// supplied here so the screenshots show a full 12 weeks whatever other tests logged.
test.describe("expenditure estimate", () => {
    const formula = { kcal: 2710, quality: "Formula", reason: "needs a week of logging", formulaKcal: 2710, weeks: [] };
    function twelveWeeks() {
        const monday = new Date();
        monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
        return Array.from({ length: 12 }, (_, i) => {
            const d = new Date(monday);
            d.setDate(d.getDate() - 7 * (11 - i));
            const weekStart = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
            return { weekStart, intakeKcal: i === 3 ? null : 2450 + ((i * 137) % 240), completeDays: i === 3 ? 0 : 6,
                expenditureKcal: 2700 + i * 25, trendKg: Math.round((84 - i * 0.35) * 100) / 100 };
        });
    }
    const mockExpenditure = (page: Page, body: unknown) =>
        page.route(url => url.pathname.endsWith("/api/food/expenditure"), route => route.fulfill({ json: { expenditure: body } }));

    test("/food (expenditure: the formula until a week is logged)", async ({ page }, info) => {
        test.skip(info.project.name.endsWith("-all-off"), "nutrition is off for this user");
        await mockExpenditure(page, formula);
        await checkPage(page, "/food", info, async p => {
            const line = p.locator(".food-expenditure");
            await expect(line).toContainText("~2,710 kcal");
            await expect(line).toContainText("formula, needs a week of logging");
        });
    });

    test("/insights (body, energy balance)", async ({ page }, info) => {
        const allOff = info.project.name.endsWith("-all-off");
        await mockExpenditure(page, { kcal: 2980, quality: "High", reason: null, formulaKcal: 2710, weeks: twelveWeeks() });
        await checkPage(page, "/insights", info, async p => {
            await p.getByRole("tab", { name: "Body" }).click();
            const heading = p.getByRole("heading", { name: "Energy balance" });
            if (allOff) {
                // Nutrition off: no panel, and nothing is fetched or worked out for it.
                await expect(heading).toHaveCount(0);
                return;
            }
            await expect(heading).toBeVisible();
            await expect(p.locator(".energy-chart .recharts-bar-rectangle").first()).toBeVisible();
            await expect(p.getByText("how sure: high")).toBeVisible();
        });
    });

    test("/insights (body, energy balance, dark)", async ({ page }, info) => {
        test.skip(info.project.name.endsWith("-all-off"), "nutrition is off for this user");
        await page.addInitScript(() => localStorage.setItem("theme", "dark"));
        await mockExpenditure(page, { kcal: 2980, quality: "Medium", reason: null, formulaKcal: 2710, weeks: twelveWeeks() });
        await checkPage(page, "/insights", info, async p => {
            await p.getByRole("tab", { name: "Body" }).click();
            await expect(p.locator("html")).toHaveClass(/dark/);
            await expect(p.getByRole("heading", { name: "Energy balance" })).toBeVisible();
        });
    });
});
