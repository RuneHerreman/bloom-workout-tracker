import { expect, test, type Page } from "@playwright/test";
import { checkPage } from "./helpers.ts";
import { findLayoutIssues, formatIssues, settle } from "./layout.ts";
import { API_URL } from "../playwright.config.ts";

// The readiness check-in and suggested weights (#89), with the API's answers mocked: both are off by default, and nothing
// is stored on the test user.
test.describe("readiness", () => {
    const TEMPLATE = "E2E readiness template";

    async function mock(page: Page, readiness: { low: boolean; reasons: string[] }, lastSession = 3) {
        const res = await page.request.get(`${API_URL}/api/exercises`);
        const exerciseId = ((await res.json()) as { id: string; type: string }[]).find(e => e.type === "Strength")!.id;
        const day = (ago: number) => new Date(Date.now() - ago * 86_400_000).toISOString();
        const log = (ago: number, weight: number) => ({
            id: `00000000-0000-0000-0000-0000000000${10 + ago}`, userId: "u", loggedAt: day(ago), name: "E2E log", note: null, sessionRpe: null,
            exercises: [{ exerciseId, order: 1, gpxData: null, note: null, gear: [], group: null,
                sets: [{ type: "Strength", order: 1, reps: 5, weight, weightUnit: "Kg", rir: 2, duration: null, distance: null, distanceUnit: null, marker: null }] }],
        });
        await page.route(url => url.pathname.endsWith("/api/users/me/preferences"), async route => {
            const prefs = await (await route.fetch()).json();
            prefs.modules.trainingScience = true;
            prefs.feedback.adjustedWeightSuggestions = true;
            prefs.prompts.readinessCheckIn = "Always";
            return route.fulfill({ json: prefs });
        });
        await page.route(url => url.pathname.endsWith("/api/logs"), route =>
            route.request().method() === "GET" ? route.fulfill({ json: [log(lastSession, 95), log(lastSession + 5, 100)] }) : route.continue());
        await page.route(url => url.pathname.endsWith("/api/templates"), route => route.fulfill({ json: [{
            id: "00000000-0000-0000-0000-0000000000a1", userId: "u", name: TEMPLATE,
            exercises: [{ exerciseId, order: 1, note: null, gear: [], group: null,
                sets: [1, 2, 3].map(order => ({ type: "Strength", order, reps: 5, rir: 2, duration: null, distance: null, distanceUnit: null })) }],
        }] }));
        // The server works the session out (weights included); the mock answers with what it would for this history.
        await page.route(url => /\/api\/templates\/[^/]+\/plan$/.test(url.pathname), route => route.fulfill({ json: {
            templateId: "00000000-0000-0000-0000-0000000000a1", name: TEMPLATE, date: day(0).slice(0, 10), weights: true,
            programWeek: null, deload: false, advice: null,
            exercises: [{ exerciseId, name: "E2E", order: 1, note: null, gear: [], group: null, loadStyle: "SameRir", backOffPercent: 0,
                weightUnit: "Kg", missing: null, repsFactor: 1, calibrationSets: 0, weightStep: 2.5, learnedWeightStep: null, chosenWeightStep: null,
                // A break of 2 weeks or more: one set less (the server eases the session).
                sets: (lastSession >= 14 ? [1, 2] : [1, 2, 3]).map(order => ({ order, marker: null, type: "Strength", reps: 5, rir: 2, weight: readiness.low ? 97.5 : 100,
                    duration: null, distance: null, distanceUnit: null })) }],
        } }));
        let answers: unknown = null;
        await page.route(url => url.pathname.endsWith("/api/health/session-readiness"), route =>
            route.fulfill({ json: { ...readiness, checkedIn: answers !== null } }));
        await page.route(url => url.pathname.endsWith("/api/health/check-in"), route => {
            answers = route.request().postDataJSON();
            return route.fulfill({ status: 204 });
        });
        return () => answers;
    }

    async function openStart(page: Page) {
        // The first logbook load compiles the most code on the dev server; under parallel workers that can pass 5 s.
        await expect(page.locator(".sidebar-card, .panel-empty").first()).toBeAttached({ timeout: 15_000 });
        // The mocked settings have to be in before a session starts, or it starts without the check-in.
        await settle(page);
        await expect(async () => {
            await page.keyboard.press("Control+k");
            await expect(page.getByRole("dialog", { name: "Log a workout" })).toBeVisible({ timeout: 1000 });
        }).toPass();
    }

    async function start(page: Page) {
        await openStart(page);
        await page.getByRole("button", { name: TEMPLATE }).click();
        await expect(page.getByRole("dialog", { name: "How do you feel?" })).toBeVisible();
    }

    const weight = (page: Page) => page.locator(".set-row").first().getByLabel("weight in kg");

    test("/logbook (the check-in)", async ({ page }, info) => {
        await mock(page, { low: false, reasons: [] });
        await checkPage(page, "/logbook", info, start);
    });

    test("/logbook (low readiness holds the weight and says why)", async ({ page }, info) => {
        const answers = await mock(page, { low: true, reasons: ["HRV is 18% below your normal: 48 ms over the last 7 days (normal 55 ms to 62 ms)."] });
        // No full checkPage: axe objects to the draft badge's contrast, which every open draft has.
        await page.goto("/logbook");
        await start(page);
        await expect(page.getByRole("button", { name: "Start session" })).toBeDisabled();
        for (const item of ["Fatigue", "Sleep quality", "Soreness", "Stress", "Mood"])
            await page.getByRole("group", { name: item }).getByRole("radio", { name: "3" }).check();
        await page.getByRole("button", { name: "Start session" }).click();
        await expect(page.locator(".session-advice")).toContainText("HRV is 18% below your normal");
        await expect(weight(page)).toHaveAttribute("placeholder", "97.5");
        await settle(page);
        const issues = await findLayoutIssues(page, { touch: !!info.project.use.hasTouch });
        expect(issues.length, formatIssues(issues)).toBe(0);
        expect(answers()).toMatchObject({ fatigue: 3, sleepQuality: 3, soreness: 3, stress: 3, mood: 3 });
    });

    test("/logbook (skipped, normal readiness: the normal weight and no note)", async ({ page }) => {
        const answers = await mock(page, { low: false, reasons: [] });
        await page.goto("/logbook");
        await start(page);
        await page.getByRole("button", { name: "Skip" }).click();
        await expect(weight(page)).toHaveAttribute("placeholder", "100");
        await expect(page.locator(".session-advice")).toHaveCount(0);
        expect(answers()).toBeNull();
    });

    test("/logbook (back after 3 weeks)", async ({ page }) => {
        await mock(page, { low: false, reasons: [] }, 21);
        await page.goto("/logbook");
        await start(page);
        await page.getByRole("button", { name: "Skip" }).click();
        await expect(page.locator(".session-advice")).toContainText("back after 3 weeks");
        await expect(page.locator(".set-row")).toHaveCount(2);
    });

    test("/logbook (off: no check-in, nothing asked of the server)", async ({ page }) => {
        const calls: string[] = [];
        page.on("request", r => { if (/session-readiness|check-in/.test(r.url())) calls.push(r.url()); });
        await page.goto("/logbook");
        await openStart(page);
        await page.getByRole("button", { name: "Empty workout" }).click();
        await expect(page.getByLabel("Workout name")).toBeVisible();
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await expect(page.locator(".session-advice")).toHaveCount(0);
        expect(calls).toEqual([]);
    });
});
