import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { findLayoutIssues, formatIssues, settle } from "./layout.ts";
import { appRoutes, publicRoutes } from "./routes.ts";
import { API_URL } from "../playwright.config.ts";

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
