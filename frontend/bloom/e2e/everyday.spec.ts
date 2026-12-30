import { expect, test, type Page } from "@playwright/test";
import { checkPage, isWorkoutList } from "./helpers.ts";
import { API_URL } from "../playwright.config.ts";

// Everyday activity (#392): a ride to school or a walk, logged but not a workout. The logs are mocked, so nothing is stored.
type Kind = "Workout" | "Everyday";

async function mockLogs(page: Page) {
    const exercises = (await (await page.request.get(`${API_URL}/api/exercises`)).json()) as { id: string; type: string }[];
    const cardio = exercises.find(e => e.type === "Cardio")!.id;
    const log = (n: number, name: string, kind: Kind) => ({
        id: `00000000-0000-4000-8000-00000000000${n}`, userId: "u", loggedAt: new Date(Date.now() - n * 86_400_000).toISOString(), name, note: null, sessionRpe: null, kind,
        exercises: [{ exerciseId: cardio, order: 1, gpxData: null, note: null, gear: [], group: null,
            sets: [{ type: "Cardio", order: 1, reps: null, weight: null, weightUnit: null, rir: null, duration: "00:20:00", distance: 5, distanceUnit: "Km", marker: null }] }],
    });
    const logs = [log(1, "Long ride", "Workout"), log(2, "To the shop", "Workout"), log(3, "Ride to school", "Everyday")];
    const changes: { id: string; kind: Kind }[] = [];
    await page.route(url => url.pathname.endsWith("/api/logs"), (route, request) => {
        if (request.method() !== "GET") return route.abort();
        const kind = isWorkoutList(new URL(request.url())) ? "Workout" : "Everyday";
        return route.fulfill({ json: logs.filter(l => l.kind === kind) });
    });
    await page.route(url => /\/api\/logs\/[^/]+$/.test(url.pathname), (route, request) =>
        route.fulfill({ json: logs.find(l => request.url().includes(l.id)) }));
    await page.route(url => /\/api\/logs\/[^/]+\/kind$/.test(url.pathname), (route, request) => {
        if (request.method() === "OPTIONS") return route.fallback();
        const found = logs.find(l => request.url().includes(l.id))!;
        found.kind = request.postDataJSON().kind;
        changes.push({ id: found.id, kind: found.kind });
        return route.fulfill({ status: 204 });
    });
    await page.route(url => url.pathname.endsWith("/api/activity-inbox/everyday-suggestion"), route => route.fulfill({ json: { suggestion: null } }));
    return { logs, changes };
}

const card = (page: Page, name: string) => page.locator(".sidebar-card", { hasText: name });

test.describe("everyday activity", () => {
    test.beforeEach(() => test.skip(test.info().project.name.endsWith("-all-off"), "the module is off"));

    test("/logbook (everyday is hidden until its filter is on)", async ({ page }, info) => {
        await mockLogs(page);
        await checkPage(page, "/logbook", info, async p => {
            await expect(card(p, "Long ride")).toBeVisible();
            await expect(card(p, "Ride to school")).toHaveCount(0);
            await p.getByRole("button", { name: "Filter" }).click();
            await p.getByRole("checkbox", { name: /Everyday activity/ }).click();
            await p.keyboard.press("Escape");
            await expect(card(p, "Ride to school")).toBeVisible();
            await expect(card(p, "Ride to school").getByRole("img", { name: "Everyday" })).toBeVisible();
        });
    });

    test("a workout becomes everyday from its menu, and Undo turns it back", async ({ page }) => {
        const { logs, changes } = await mockLogs(page);
        await page.goto("/logbook");
        await card(page, "To the shop").click();
        await page.locator(".actions-row").getByRole("button", { name: "More actions" }).click();
        await page.getByRole("button", { name: "Make it everyday" }).click();
        await expect(page.getByText("“To the shop” is everyday now")).toBeVisible();
        await page.getByRole("button", { name: "Undo" }).click();
        await expect.poll(() => changes).toEqual([{ id: logs[1].id, kind: "Everyday" }, { id: logs[1].id, kind: "Workout" }]);
    });

    test("several at once while selecting", async ({ page }) => {
        const { changes } = await mockLogs(page);
        await page.goto("/logbook");
        await expect(card(page, "Long ride")).toBeVisible();
        await page.getByRole("button", { name: "Logbook actions" }).click();
        await page.getByRole("button", { name: "Select logs" }).click();
        await page.getByRole("checkbox", { name: "Select all" }).check();
        await page.getByRole("button", { name: "Make everyday" }).click();
        await expect(page.getByText("2 logs are everyday now")).toBeVisible();
        expect(changes.map(c => c.kind)).toEqual(["Everyday", "Everyday"]);
    });

    test("/logbook/inbox (log one as everyday)", async ({ page }, info) => {
        const accepted: string[] = [];
        await page.route(url => url.pathname.endsWith("/api/activity-inbox"), route => route.fulfill({ json: { items: [{
            id: "a1", source: "strava", name: "Morning ride", exercise: "Cycling", category: "cycling", startedAt: new Date(Date.now() - 3_600_000).toISOString(),
            durationMinutes: 18, distanceKm: 5.2, avgHeartRate: 118, kcal: 140, overlaps: [],
        }] } }));
        await page.route(url => url.pathname.endsWith("/api/activity-inbox/a1/accept"), (route, request) => {
            accepted.push(new URL(request.url()).search);
            return route.fulfill({ json: { loggedWorkoutId: "00000000-0000-4000-8000-000000000001" } });
        });
        await page.route(url => url.pathname.endsWith("/api/activity-inbox/everyday-suggestion"), route => route.fulfill({ json: {
            suggestion: { source: "strava", category: "cycling", maxMinutes: 25, count: 3 } } }));
        await checkPage(page, "/logbook/inbox", info, async p => {
            await p.getByRole("button", { name: "More for Morning ride" }).click();
            await p.getByRole("button", { name: "Log as everyday" }).click();
            // The third by hand: Bloom asks whether to always do this.
            await expect(p.getByText(/up to 25 min: always everyday\?/)).toBeVisible();
        });
        expect(accepted).toEqual(["?kind=Everyday"]);
    });
});
