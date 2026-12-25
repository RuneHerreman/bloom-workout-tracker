import { expect, test, type Page } from "@playwright/test";
import { checkPage, pickDate } from "./helpers.ts";

// Goals with progress (#80), with the API's answers mocked so nothing is stored on the test user.
test.describe("goals", () => {
    const iso = (ahead: number) => {
        const d = new Date();
        d.setDate(d.getDate() + ahead);
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    };
    const base = {
        exerciseId: null, reps: null, distanceKm: null, periods: null, startDate: iso(-60), startValue: null, deadline: null,
        status: "Active", achievedOn: null, lowerIsBetter: false, announce: false,
    };
    const progress = { current: null, done: 0, reachedOn: null, ratePerWeek: null, projectedOn: null, periodsDone: null, points: [] };
    const WEIGHT = {
        ...base, id: "00000000-0000-4000-8000-000000000001", kind: "BodyWeight", target: 75, startValue: 82, deadline: iso(90), lowerIsBetter: true,
        progress: {
            ...progress, current: 78.4, done: 0.51, ratePerWeek: -0.6, projectedOn: iso(40),
            points: Array.from({ length: 40 }, (_, i) => ({ date: iso(-59 + i * 1.5), value: 82 - i * 0.09 + (i % 3) * 0.2, trend: 82 - i * 0.09 })),
        },
    };
    const FREQUENCY = {
        ...base, id: "00000000-0000-4000-8000-000000000002", kind: "Frequency", target: 3, periods: 4,
        progress: { ...progress, current: 2, done: 0.5, periodsDone: 2, points: Array.from({ length: 12 }, (_, i) => ({ date: iso(-77 + i * 7), value: i % 4, trend: null })) },
    };
    const MISSED = {
        ...base, id: "00000000-0000-4000-8000-000000000003", kind: "BodyFat", target: 14, startValue: 18, lowerIsBetter: true, status: "Missed", deadline: iso(-2),
        progress: { ...progress, current: 15.2, done: 0.7 },
    };
    const REACHED = {
        ...base, id: "00000000-0000-4000-8000-000000000004", kind: "Distance", target: 100, periods: 1, status: "Achieved", achievedOn: iso(-1), announce: true,
        progress: { ...progress, current: 104, done: 1, periodsDone: 1 },
    };
    const ARCHIVED = { ...base, id: "00000000-0000-4000-8000-000000000005", kind: "BodyWeight", target: 70, status: "Archived", progress: null };

    const LIFT = {
        ...base, id: "00000000-0000-4000-8000-000000000006", kind: "Lift", target: 140, startValue: 120,
        progress: { ...progress, current: 131, done: 0.55, ratePerWeek: 0.6, projectedOn: iso(40), eta: { outlook: "OnTrend", from: iso(25), to: iso(60) } },
    };
    const STUCK = { ...LIFT, id: "00000000-0000-4000-8000-000000000007", target: 150, progress: { ...LIFT.progress, projectedOn: null, eta: { outlook: "NotOnTrend", from: null, to: null } } };

    /** Answers everything under /api/goals; returns what was sent. */
    async function mock(page: Page, goals: unknown[]) {
        const sent: { method: string; path: string; body: unknown }[] = [];
        await page.route(url => /\/api\/goals(\/|$)/.test(url.pathname), route => {
            const req = route.request();
            const path = new URL(req.url()).pathname.replace(/^.*\/api\//, "");
            if (req.method() === "GET") return route.fulfill({ json: { goals } });
            sent.push({ method: req.method(), path, body: req.postDataJSON() });
            return req.method() === "POST" && path === "goals"
                ? route.fulfill({ json: { id: "00000000-0000-4000-8000-000000000009" } })
                : route.fulfill({ status: 204 });
        });
        return sent;
    }

    const card = (page: Page, title: string) => page.getByTestId("goal-card").filter({ hasText: title });

    test("/insights goals (an opened weight goal)", async ({ page }, info) => {
        test.skip(info.project.name.endsWith("-all-off"), "goals are off");
        await mock(page, [WEIGHT, FREQUENCY, MISSED, REACHED, ARCHIVED]);
        await checkPage(page, "/insights", info, async p => {
            const weight = card(p, "Body weight 75 kg");
            await weight.getByRole("button", { name: /Body weight/ }).click();
            await expect(weight.getByRole("img", { name: /trend and target, projected for/ })).toBeVisible();
            await expect(weight.locator("dt", { hasText: "Projected" })).toBeVisible();
            await expect(weight).toContainText("On track · Around");
            await card(p, "3 sessions a week").getByRole("button", { name: /sessions/ }).click();
            await p.getByText("Archived (1)").click();
        });
    });

    // #92
    test("/insights goals (a lift's likely dates)", async ({ page }, info) => {
        test.skip(info.project.name.endsWith("-all-off"), "goals are off");
        await mock(page, [LIFT, STUCK]);
        await checkPage(page, "/insights", info, async p => {
            const rising = card(p, "140 kg");
            await expect(rising).toContainText(/\d+ \w+( \d{4})? – \d+ \w+/);
            await rising.getByRole("button", { name: /140 kg/ }).click();
            await expect(rising.locator("dt", { hasText: "Likely" })).toBeVisible();
            await expect(card(p, "150 kg")).toContainText("Not on track");
        });
    });

    test("a missed goal is extended or archived", async ({ page }, info) => {
        test.skip(info.project.name.endsWith("-all-off"), "goals are off");
        const sent = await mock(page, [MISSED, WEIGHT]);
        await page.goto("/insights");
        const missed = card(page, "Body fat 14%");
        await expect(missed).toContainText("Missed");
        // Extend and Archive wait until the card is opened (the Missed chip says it).
        await expect(missed.getByRole("button", { name: "Extend" })).toHaveCount(0);
        await missed.getByRole("button", { name: /Body fat 14%/ }).click();
        await missed.getByRole("button", { name: "Extend" }).click();
        await pickDate(page, missed.getByLabel("New deadline"), iso(20));
        await missed.getByRole("button", { name: "Save" }).click();
        await expect.poll(() => sent).toContainEqual({ method: "PUT", path: `goals/${MISSED.id}/deadline`, body: { deadline: iso(20), today: iso(0) } });
        await missed.getByRole("button", { name: "Archive" }).click();
        await expect.poll(() => sent.at(-1)?.path).toBe(`goals/${MISSED.id}/archive`);
    });

    test("/insights goals (a new goal)", async ({ page }, info) => {
        test.skip(info.project.name.endsWith("-all-off"), "goals are off");
        const sent = await mock(page, []);
        await checkPage(page, "/insights", info, async p => {
            await p.getByRole("button", { name: "New goal" }).click();
            await expect(p.getByRole("dialog", { name: "New goal" })).toBeVisible();
        });
        const dialog = page.getByRole("dialog", { name: "New goal" });
        await dialog.getByRole("button", { name: "Set goal" }).click();
        await expect(dialog.getByRole("alert")).toHaveText("Pick an exercise.");
        await dialog.getByRole("combobox", { name: "Exercise" }).click();
        await dialog.getByRole("listbox").getByRole("option").first().click();
        await dialog.getByRole("textbox", { name: "Weight" }).fill("140");
        await dialog.getByRole("textbox", { name: "Reps" }).fill("5");
        await pickDate(page, dialog.getByLabel(/Deadline/), iso(100));
        await dialog.getByRole("button", { name: "Set goal" }).click();
        await expect(dialog).toBeHidden();
        expect(sent.at(-1)).toMatchObject({ method: "POST", path: "goals", body: { kind: "Lift", target: 140, reps: 5, deadline: iso(100), today: iso(0) } });
        expect((sent.at(-1)!.body as { exerciseId?: string }).exerciseId).toMatch(/^[0-9a-f-]{36}$/);
    });

    test("/dashboard (goals and a reached one)", async ({ page }, info) => {
        test.skip(info.project.name.endsWith("-all-off"), "goals are off");
        const sent = await mock(page, [WEIGHT, FREQUENCY, MISSED, REACHED]);
        await checkPage(page, "/dashboard", info, async p => {
            await expect(p.locator(".goals-widget")).toContainText("Body weight 75 kg");
            await expect(p.locator(".goals-widget")).toContainText("Deadline passed");
            await expect(p.locator(".goals-widget")).not.toContainText("100 km");
        });
        const notice = page.locator(".goal-notice");
        await expect(notice).toContainText("Goal reached: Cardio 100 km a month");
        await notice.getByRole("button", { name: "Nice" }).click();
        await expect(notice).toBeHidden();
        await expect.poll(() => sent.at(-1)?.path).toBe(`goals/${REACHED.id}/seen`);
    });

    test("off: no widget, no link, nothing asked", async ({ page }) => {
        let asked = 0;
        await page.route(url => url.pathname.endsWith("/api/users/me/preferences"), async route => {
            const prefs = await (await route.fetch()).json();
            prefs.modules.goals = false;
            return route.fulfill({ json: prefs });
        });
        await page.goto("/insights");
        await expect(page.getByRole("heading", { name: "Insights" })).toBeVisible();
        await expect(page.locator(".goals-section")).toHaveCount(0);
        // The preferences are known now, so from here on nothing may ask.
        page.on("request", r => { if (/\/api\/goals/.test(r.url())) asked++; });
        await page.locator('a[href="/dashboard"]:visible').first().click();
        await expect(page.locator(".dashboard-body .dash-section").first()).toBeVisible({ timeout: 15_000 });
        await expect(page.locator(".goals-widget")).toHaveCount(0);
        await expect(page.locator('a[href="/goals"]')).toHaveCount(0);
        expect(asked).toBe(0);
    });
});
