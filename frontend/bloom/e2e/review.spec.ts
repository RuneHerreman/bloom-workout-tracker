import { expect, test } from "@playwright/test";
import { checkPage } from "./helpers.ts";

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

    test("Review is the week and the leaderboard, a tab each, and old addresses still work", async ({ page }, info) => {
        const allOff = info.project.name.endsWith("-all-off");
        await page.goto("/review");
        await expect(page).toHaveURL(/\/review\/week$/);
        await expect(page.getByRole("heading", { name: "Sets per muscle group" })).toBeVisible();
        const tabs = page.getByRole("tablist", { name: "Review" });
        if (allOff) return expect(tabs).toHaveCount(0);   // the leaderboard is off: nothing to choose
        await expect(tabs.getByRole("tab", { name: "Week" })).toHaveAttribute("aria-selected", "true");
        await tabs.getByRole("tab", { name: "Leaderboard" }).click();
        await expect(page).toHaveURL(/\/review\/leaderboard$/);
        await expect(page.getByRole("radiogroup", { name: "Ranking metric" })).toBeVisible();
        await expect(page.getByRole("heading", { name: "Review", level: 1 })).toBeVisible();
        await page.goto("/leaderboard");
        await expect(page).toHaveURL(/\/review\/leaderboard$/);
        await expect(tabs.getByRole("tab", { name: "Leaderboard" })).toHaveAttribute("aria-selected", "true");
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

    test("/review/week (pick a week from the calendar)", async ({ page }, info) => {
        test.skip(info.project.name !== "desktop", "phones use their own date wheel");
        await page.goto("/review/week/2026-W11");
        await page.getByRole("button", { name: "2026 W11" }).click();
        const calendar = page.getByRole("dialog", { name: "Pick a week" });
        await expect(calendar.locator(".ui-cal-day.picked")).toHaveCount(7);
        await calendar.locator('[data-date="2026-03-05"]').hover();
        await expect(calendar.locator(".ui-cal-day.hovered")).toHaveCount(7);
        await calendar.locator('[data-date="2026-03-05"]').click();
        await expect(page).toHaveURL(/\/review\/week\/2026-W10$/);
        await expect(calendar).toHaveCount(0);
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
            await expect(p.getByText("9 days", { exact: true })).toBeVisible();
            // Only the part that is switched off goes: distance with cardio, sleep with health data, goal weeks with goals, weight with Sensitive numbers.
            const optional = [p.getByText("Distance", { exact: true }), p.getByText("Sleep per night"), p.getByText("37/51"), p.getByText("80 kg", { exact: true })];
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

    test("/year/2025 (a failed load can be tried again)", async ({ page }) => {
        let fail = true;
        await page.route(url => /\/api\/review\/year\/\d+$/.test(url.pathname), route => fail ? route.fulfill({ status: 500, json: {} }) : route.fulfill({ json: yearFor(2025) }));
        await page.goto("/year/2025");
        await expect(page.getByText("Couldn't load your year.")).toBeVisible();
        fail = false;
        await page.getByRole("button", { name: "Try again" }).click();
        await expect(page.getByRole("heading", { name: "Personal records" })).toBeVisible();
    });
});
