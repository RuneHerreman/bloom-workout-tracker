import { expect, test, type Page } from "@playwright/test";
import { checkPage } from "./helpers.ts";

// One graph per exercise (#393) and active minutes (#394), with the API's answers mocked.
const day = (ago: number) => { const d = new Date(Date.now() - ago * 86_400_000); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const RIDE = "00000000-0000-4000-8000-0000000000a1", SQUAT = "00000000-0000-4000-8000-0000000000b1";

async function mockSeries(page: Page) {
    const none = { sessions: 0, sets: 0, volumeKg: 0, distanceKm: 0, minutes: 0, paceSecPerKm: null };
    const ride = (km: number) => ({ sessions: 1, sets: 1, volumeKg: 0, distanceKm: km, minutes: km * 3, paceSecPerKm: 180 });
    const session = (workoutId: string, ago: number, kind: string, km: number) => ({ workoutId, exerciseId: RIDE, date: day(ago), kind, sets: 1, volumeKg: 0, distanceKm: km, minutes: km * 3, paceSecPerKm: 180 });
    await page.route(url => url.pathname.endsWith("/api/insights/exercises"), (route, request) => {
        const url = new URL(request.url());
        return route.fulfill({ json: {
            from: day(6), to: day(0), bucket: url.searchParams.get("bucket") ?? "Day", selected: RIDE, measure: "Cardio", hasEveryday: true,
            exercises: [{ exerciseId: RIDE, name: "Cycling", measure: "Cardio", sessions: 2, lastDay: day(1) }, { exerciseId: SQUAT, name: "Squat", measure: "Strength", sessions: 1, lastDay: day(3) }],
            points: [6, 5, 4, 3, 2, 1, 0].map(ago => {
                const [training, everyday] = [ago === 2 ? ride(40) : none, ago === 1 ? ride(5) : none];
                return { start: day(ago), all: ago === 2 ? training : everyday, training, everyday };
            }),
            sessions: [session("w1", 2, "Workout", 40), session("w2", 1, "Everyday", 5)],
        } });
    });
}

const fact = (page: Page, label: string) => page.getByRole("region", { name: "Insights" }).locator("div", { has: page.getByText(label, { exact: true }) }).last();

test.describe("exercise page", () => {
    test.beforeEach(() => test.skip(test.info().project.name.endsWith("-all-off"), "cardio is off"));

    test("/insights/exercises/:id (training and everyday in one graph)", async ({ page }, info) => {
        await mockSeries(page);
        await checkPage(page, `/insights/exercises/${RIDE}?range=1W`, info, async p => {
            await expect(p.getByRole("heading", { name: "Cycling" })).toBeVisible();
            await expect(p.locator(".ui-legend").getByText("Everyday")).toBeVisible();
            await expect(fact(p, "Sessions")).toContainText("2");
            await p.getByRole("tab", { name: "Count" }).or(p.getByRole("radio", { name: "Count" })).first().click();
            await expect(p).toHaveURL(/show=count/);
        });
    });

    test("only everyday, from the filter next to the exercise", async ({ page }) => {
        await mockSeries(page);
        await page.goto(`/insights/exercises/${RIDE}?range=1W`);
        await page.getByRole("button", { name: /^Activity/ }).click();
        await page.getByRole("dialog").getByText("Everyday", { exact: true }).click();
        await expect(page).toHaveURL(/kind=everyday/);
        await expect(fact(page, "Sessions")).toContainText("1");
        await expect(fact(page, "Longest")).toContainText("5");
    });
});

test.describe("active minutes", () => {
    test("/insights/active-minutes (against the WHO's range)", async ({ page }, info) => {
        test.skip(info.project.name.endsWith("-all-off"), "health data is off");
        const days = Array.from({ length: 28 }, (_, i) => ({ date: day(27 - i), source: "GoogleHealth", active: 30, vigorous: 10, light: 90, guideline: 40 }));
        await page.route(url => url.pathname.endsWith("/api/health/active-minutes"), route => route.fulfill({ json: { days, logged: [{ date: day(3), training: 45, everyday: 15 }] } }));
        await checkPage(page, "/insights/active-minutes?range=3M", info, async p => {
            await expect(p.getByText("WHO range: 150 to 300 min a week")).toBeVisible();
            await expect(p.getByText("Vigorous, counted twice")).toBeVisible();
            await expect(p.getByText("Logged in this period")).toBeVisible();
        });
    });
});
