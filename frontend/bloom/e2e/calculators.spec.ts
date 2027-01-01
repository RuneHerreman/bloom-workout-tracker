import { expect, test, type Page } from "@playwright/test";
import { checkPage, isWorkoutList } from "./helpers.ts";

// Macros, fuel and 1RM are tabs on one page; the layout of each on its own data is covered by layout.spec.ts.
const BENCH = "019d059e-d220-71db-8a1a-ec7569490001";
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const day = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return iso(d); };
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const set = (over: object) => ({ type: "Strength", order: 1, duration: null, distance: null, distanceUnit: null, reps: null, weight: null, weightUnit: null, rir: null, marker: null, loadKg: null, target: null, ...over });
const session = (n: number, exerciseId: string, sets: object[]) => ({ id: `00000000-0000-4000-8000-0000000${10000 + n}`, userId: "u", loggedAt: `${day(-n)}T10:00:00Z`, name: "Push", note: null, sessionRpe: null,
    exercises: [{ exerciseId, order: 1, gpxData: null, note: null, gear: [], group: null, sets }] });

/** Someone of 80 kg who benches every other day (and did more last summer), whose burn Bloom has measured, with a long ride planned tomorrow. Returns what the page tried to save. */
async function mock(page: Page, { peers = false, macros = {} as object, held = undefined as Promise<void> | undefined } = {}) {
    const saved: string[] = [];
    const benches = [...Array.from({ length: 14 }, (_, i) => [2 * i + 1, 80]), [200, 100]].map(([ago, weight]) => session(ago!, BENCH, [set({ reps: 5, weight, weightUnit: "Kg", rir: 0 })]));
    const ride = { id: "ride", name: "Long ride", userId: "u", exercises: [{ exerciseId: "bike", order: 1, note: null, gear: [], group: null, sets: [set({ type: "Cardio", duration: "02:10:00" })] }] };
    const replies: [RegExp, (json: never) => unknown][] = [
        [/\/users\/me$/, (me: object) => ({ ...me, sex: "Male", birthDate: "1990-01-01", height: 180, weight: 80 })],
        [/\/users\/me\/preferences$/, (p: { feedback: object }) => ({ ...p, feedback: { ...p.feedback, peerComparison: peers, trainingDayTargets: true, expenditureEstimate: true } })],
        [/\/body$/, () => Array.from({ length: 20 }, (_, i) => ({ date: day(i - 19), weightKg: 80, bodyFatPct: null, source: "Manual" }))],
        [/\/food\/expenditure$/, () => ({ expenditure: { kcal: 2600, quality: "High", reason: null, formulaKcal: 2500, weeks: [], missing: [] } })],
        [/\/food\/targets$/, () => ({ targets: null })],
        [/\/food\/check-in$/, () => ({ enabled: true, goal: null, checkIn: null })],
        [/\/insights\/lifts$/, () => ({ from: day(-30), to: day(0), selected: BENCH, lifts: [], sessions: [{ workoutId: "w", date: day(-200), e1rmKg: 116, heaviestKg: 100, repsAtHeaviest: 5, sets: 1, volumeKg: 500, isRecord: true }] })],
        [/\/programs$/, () => ({ programs: [{ id: "p", name: "Base", startDate: day(-14), endDate: null, repeats: true, raceId: null, changes: [], shifts: [], links: [],
            days: [{ weekday: WEEKDAYS[new Date(`${day(1)}T12:00`).getDay()], templateId: "ride", longRun: false, fuelRehearsal: false, lighterLegs: false }],
            weeks: [{ rir: null, repsDelta: 0, setDelta: 0, deload: false, cardioKm: null, distances: null }] }] })],
        [/\/templates$/, () => [ride]],
        [/\/exercises$/, (all: object[]) => [...all, { id: "bike", name: "Cycling", type: "Cardio", discipline: "Ride", targetMuscles: [], mainMuscles: [], bodyweightShare: null, isCustom: false, description: "" }]],
    ];
    await page.addInitScript(m => { if (!localStorage.getItem("bloom.macros")) localStorage.setItem("bloom.macros", JSON.stringify(m)); }, { goal: "lose", rate: 0.5, protein: 2.2, meals: 4, target: 76, by: null, shift: 10, ...macros });
    await page.route(url => url.pathname.includes("/api/"), async route => {
        const url = new URL(route.request().url()), method = route.request().method();
        if (url.pathname.endsWith("/food/what-if")) {
            const { intakeKcal, weeks } = route.request().postDataJSON() as { intakeKcal: number; weeks: number };
            await held;
            return route.fulfill({ json: { projection: { startWeightKg: 79.6, expenditureKcal: 2600, expenditureSource: "Estimate", intakeKcal, rangeBasis: "", rangeSource: "Measured", training: [],
                weeks: Array.from({ length: weeks + 1 }, (_, week) => { const kg = 79.6 + ((intakeKcal - 2600) * 7 * week) / 7700; return { week, ends: day(7 * week), weightKg: kg, lowKg: kg - 0.05 * week, highKg: kg + 0.05 * week, expenditureKcal: 2600 }; }) } } });
        }
        if (method !== "GET") { if (method !== "OPTIONS" && /\/(users\/me|body|food)(\/|$)/.test(url.pathname)) saved.push(`${method} ${url.pathname}`); return route.fallback(); }
        if (isWorkoutList(url)) { await held; return route.fulfill({ json: benches }); }
        const reply = replies.find(([path]) => path.test(url.pathname));
        if (!reply) return route.fallback();
        const real = /users\/me|exercises$/.test(url.pathname) ? await (await route.fetch()).json() as never : undefined as never;
        if (!/users\/me/.test(url.pathname)) await held;
        return route.fulfill({ json: reply[1](real) });
    });
    return saved;
}

test.describe("calculators", () => {
    // A reply still on its way when a test ends is nobody's problem.
    test.afterEach(({ page }) => page.unrouteAll({ behavior: "ignoreErrors" }));

    test("old addresses open their tab, with what was filled in", async ({ page }, info) => {
        test.skip(info.project.name.endsWith("-all-off"), "most tabs are off");
        for (const [from, tab] of [["macro-calculator", "Macros"], ["one-rep-max", "1RM"], ["cardio-fuel?sport=Cycling&time=2:10", "Fuel"]]) {
            await page.goto(`/tools/${from}`);
            await expect(page.getByRole("tab", { name: tab, exact: true })).toHaveAttribute("aria-selected", "true");
        }
        await expect(page.getByRole("complementary", { name: "Your session" })).toContainText("Cycling");
        await expect(page.getByText("2:10").first()).toBeVisible();
        await page.getByRole("tab", { name: "1RM" }).click();
        await expect(page).toHaveURL(/\/calculators\/1rm$/);
    });

    test("a calculator that's turned off has no tab", async ({ page }, info) => {
        test.skip(!info.project.name.endsWith("-all-off"), "for a user with everything off");
        await page.goto("/calculators");
        await expect(page).toHaveURL(/\/calculators\/1rm$/);
        await expect(page.getByRole("region", { name: "A set you did" })).toBeVisible();
        await expect(page.getByRole("tab", { name: "Fuel" })).toHaveCount(0);
        await page.goto("/calculators/fuel");
        await expect(page.getByText("Fuel is turned off. Your data is still there.")).toBeVisible();
    });

    test.describe("filled in", () => {
        test.beforeEach(() => test.skip(test.info().project.name.endsWith("-all-off"), "most tabs are off"));

        test("macros: a target weight at a pace, and what to eat on training and rest days", async ({ page }, info) => {
            await mock(page);
            await checkPage(page, "/calculators/macros", info, async p => {
                const eat = p.getByRole("region", { name: "What to eat" });
                // Trained half the days: 10 % more on those is 10 % less on the others.
                // 0.5 % of 80 kg a week is 0.4 kg: 440 kcal a day under the 2,600 Bloom measured.
                await expect(eat).toContainText("2,160kcal");
                await expect(eat).toContainText("Maintenance 2,600");
                await expect(eat).toContainText("2,376 kcal");
                await expect(eat).toContainText("1,944 kcal");
                await expect(p.getByRole("region", { name: "Where it takes you" })).toContainText("76 kg (75.5–76.5)");
            });
        });

        test("macros: a day to be there by, and one that's too soon", async ({ page }) => {
            await mock(page, { macros: { by: day(70) } });
            await page.goto("/calculators/macros");
            await expect(page.getByText("0.4 kg a week")).toBeVisible();
            await expect(page.getByRole("region", { name: "What to eat" })).toContainText("2,160kcal");
            await page.evaluate(by => localStorage.setItem("bloom.macros", JSON.stringify({ ...JSON.parse(localStorage.getItem("bloom.macros")!), by })), day(10));
            await page.reload();
            await expect(page.getByText(/^Too soon\. .+ at the earliest\.$/)).toBeVisible();
            await expect(page.getByRole("button", { name: "Use as my plan" })).toBeDisabled();
        });

        test("macros: a friend's numbers stay on the page and leave yours alone", async ({ page }, info) => {
            const saved = await mock(page);
            await checkPage(page, "/calculators/macros", info, async p => {
                const rail = p.getByRole("complementary", { name: "Your goal" }), eat = p.getByRole("region", { name: "What to eat" });
                await rail.getByRole("button", { name: "Edit" }).click();
                await rail.getByLabel("Weight", { exact: true }).fill("84");
                await rail.getByLabel("Height", { exact: true }).fill("165");
                await rail.getByRole("radio", { name: "Female", exact: true }).click();
                await expect(rail.getByText("Date of birth")).toBeVisible();
                await rail.getByRole("button", { name: "Done" }).click();
                await expect(rail).toContainText("165 cm");
                // What Bloom measured is about you: a friend gets the formula, a graph from their own weight, and no "my plan".
                await expect(eat).toContainText("Maintenance");
                await expect(eat).not.toContainText("Maintenance 2,600");
                await expect(p.getByRole("region", { name: "Where it takes you" })).toContainText("84 kg");
                await expect(p.getByRole("button", { name: /^(Use as my plan|Compare another plan)$/ })).toHaveCount(0);
            });
            expect(saved).toEqual([]);
            await page.reload();
            await expect(page.getByRole("complementary", { name: "Your goal" })).toContainText("180 cm");
        });

        test("macros: another plan next to yours, from the same weight", async ({ page }, info) => {
            await mock(page);
            await checkPage(page, "/calculators/macros", info, async p => {
                await p.getByRole("button", { name: "Compare another plan" }).click();
                const popup = p.getByRole("dialog");
                await expect(popup).toContainText("80 kg");
                await expect(popup).toContainText("In 8 weeks");
                await popup.getByRole("radio", { name: "26 wk" }).click();
                await expect(popup).toContainText("In 26 weeks");
            });
        });

        test("fuel: the ride you planned, and what to pack for it", async ({ page }, info) => {
            await mock(page);
            await checkPage(page, "/calculators/fuel", info, async p => {
                await expect(p.getByRole("button", { name: /· Long ride$/ })).toHaveAttribute("aria-pressed", "true");
                await p.getByRole("button", { name: /^Sports drink/ }).click();
                const need = p.getByRole("region", { name: "What you need" });
                await expect(need).toContainText("125 g");
                await expect(need.getByRole("row").filter({ hasText: "Gel" })).toContainText("3 × 25 g");
                await expect(need.getByRole("row").filter({ hasText: "Sports drink" })).toContainText("1 × 500 ml");
                await expect(need.getByRole("row").filter({ hasText: "Water" })).toContainText("1 × 500 ml");
                await p.getByRole("button", { name: "Another session" }).click();
                await expect(p.getByRole("button", { name: /· Long ride$/ })).toHaveAttribute("aria-pressed", "false");
            });
        });

        test("1RM: your next set, its plates and the warm-up", async ({ page }, info) => {
            await mock(page, { peers: true });
            await checkPage(page, "/calculators/1rm", info, async p => {
                const next = p.getByRole("region", { name: "Your next set" });
                // 80 kg × 5 to failure: 5 more with 2 left in the tank is 75 kg at most.
                await expect(next.getByRole("row").last()).toContainText("Yours");
                await expect(next.getByRole("row").nth(1)).toContainText("20 kg × 10");
                await expect(next.getByRole("row").nth(1)).toContainText("Empty bar");
                await expect(p.getByRole("region", { name: "A set you did" })).toContainText("Strength level");
                await next.getByRole("button", { name: "Bar and plates" }).click();
                await p.getByRole("dialog").getByRole("radio", { name: "15 kg" }).click();
                await expect(next.getByRole("row").nth(1)).toContainText("15 kg × 10");
            });
        });

        for (const tab of ["macros", "fuel", "1rm"]) {
            test(`${tab}: nothing moves when the numbers come in`, async ({ page }) => {
                let release = () => {};
                await mock(page, { held: new Promise<void>(go => { release = go; }) });
                await page.goto(`/calculators/${tab}`);
                const cards = () => page.locator(".tool-body .ui-card").evaluateAll(all => all.map(c => { const r = c.getBoundingClientRect(); return [r.top + scrollY, r.height]; }));
                await expect(page.locator(".tool-body .skeleton").first()).toBeVisible();
                await page.evaluate(() => document.fonts.ready);
                const before = await cards();
                release();
                await expect(page.locator(".tool-body .skeleton")).toHaveCount(0);
                await expect(page.locator(".tool-waiting")).toHaveCount(0);
                const after = await cards();
                expect(after).toHaveLength(before.length);
                // A planned session adds its own row of choices to Fuel; the cards next to or under it aren't counted then.
                if (tab !== "fuel") after.flat().forEach((v, i) => expect(Math.abs(v - before.flat()[i]!), `card ${Math.floor(i / 2) + 1}: ${before.join(" ")} became ${after.join(" ")}`).toBeLessThanOrEqual(1));
            });
        }
    });
});
