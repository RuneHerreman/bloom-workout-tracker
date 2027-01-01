import { expect, test, type Page } from "@playwright/test";
import { checkPage } from "./helpers.ts";

// The race pages, and a plan built for a race. The API is played by a small store in the test, so nothing is saved on the test user.
const day = (ahead: number) => { const d = new Date(Date.now() + ahead * 86_400_000); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const empty = { distanceKm: null, swimMinutes: null, bikeMinutes: null, transition1Minutes: null, transition2Minutes: null, swimKm: null, bikeKm: null, runKm: null, course: null, result: null };
const half = { ...empty, id: "half", name: "Ghent half", date: day(120), startTime: "10:00:00", sport: "Running", distanceKm: 21.1, minutes: 110, effort: "AllOut",
    course: { lengthM: 21100, heightsM: Array.from({ length: 200 }, (_, i) => Math.round(40 + 30 * Math.sin(i / 15))) } };
const tri = { ...empty, id: "tri", name: "Sea triathlon", date: day(160), startTime: "09:00:00", sport: "Triathlon", minutes: 165, effort: "Steady",
    swimMinutes: 30, transition1Minutes: 3, bikeMinutes: 75, transition2Minutes: 2, swimKm: 1.5, bikeKm: 40, runKm: 10 };
const past = { ...empty, id: "past", name: "City 10K", date: day(-20), startTime: "10:00:00", sport: "Running", distanceKm: 10, minutes: 55, effort: "AllOut" };
const exercise = (id: string, name: string, discipline: string | null) => ({ id, name, type: discipline ? "Cardio" : "Strength", discipline, targetMuscles: [], equipment: [], isCustom: false });

const easy = { id: "easy", name: "Easy run", userId: "u", exercises: [{ exerciseId: "run", order: 1, note: null, gear: [], group: null, sets: [{ type: "Cardio", order: 1, reps: null, duration: "00:30:00", distance: 5, distanceUnit: "Km", rir: null, marker: null, target: null }] }] };

async function mockRaces(page: Page, running?: object) {
    const fuel = { limitGramsPerHour: 60, limitSetAt: null, races: [structuredClone(past), structuredClone(half), structuredClone(tri)] as (Omit<typeof half, "course" | "result"> & { course: unknown; result: unknown })[], intakes: [] };
    const sent: { path: string; body: { name?: string; raceId?: string; weeks?: { distances: { km: number }[] }[]; exercises?: { sets: { distanceUnit: string; duration: string }[] }[] } }[] = [];
    const programs: object[] = running ? [running] : [];
    await page.route(url => /\/api\/(cardio-fuel|programs|templates|exercises|goals)(\/|$)/.test(url.pathname), (route, request) => {
        const path = new URL(request.url()).pathname.replace(/^.*\/api\//, "").replace(/\/$/, ""), method = request.method();
        if (method === "OPTIONS") return route.fallback();
        if (method !== "GET") sent.push({ path, body: request.postDataJSON() });
        if (path.startsWith("cardio-fuel/races/")) {
            const id = path.split("/")[2]!, race = { ...request.postDataJSON(), id };
            fuel.races = [...fuel.races.filter(r => r.id !== id), race];
        }
        if (path.startsWith("cardio-fuel")) return route.fulfill({ json: { fuel } });
        if (path === "exercises") return route.fulfill({ json: [exercise("run", "Running", "Run"), exercise("ride", "Cycling", "Ride"), exercise("swim", "Swimming", "Swim")] });
        if (path === "templates") return route.fulfill({ json: method === "GET" ? (running ? [easy] : []) : { workoutTemplateId: `t${sent.length}` } });
        if (path === "programs" && method === "GET") return route.fulfill({ json: { programs } });
        if (path === "programs") programs.push({ ...request.postDataJSON(), id: "p", startDate: null, repeats: false, raceId: null, endDate: null, changes: [] });
        if (path === "programs/p/start") programs[0] = { ...programs[0], ...request.postDataJSON(), endDate: half.date };
        if (path.startsWith("programs")) return route.fulfill({ json: { program: programs[0] } });
        return method === "GET" ? route.fulfill({ json: { goals: [] } }) : route.fulfill({ json: { goalId: "g" } });
    });
    return sent;
}

test.describe("races", () => {
    test.beforeEach(() => test.skip(test.info().project.name.endsWith("-all-off"), "the module is off"));

    test("/races (ahead and done)", async ({ page }, info) => {
        await mockRaces(page);
        await checkPage(page, "/races", info);
        await expect(page.getByText("120 days")).toBeVisible();
    });

    test("/races/half (a hilly course)", async ({ page }, info) => {
        await mockRaces(page);
        await checkPage(page, "/races/half", info);
        await expect(page.getByText(/m of climbing/)).toBeVisible();
        // The splits end on the goal, whatever the hills.
        await expect(page.getByRole("cell", { name: "1:50:00" })).toBeVisible();
    });

    test("/races/tri (every leg)", async ({ page }, info) => {
        await mockRaces(page);
        await checkPage(page, "/races/tri", info);
        await expect(page.getByText("32.0 km/h")).toBeVisible();
    });

    test("/races/half (builds a plan)", async ({ page }, info) => {
        const sent = await mockRaces(page);
        await checkPage(page, "/races/half", info, async p => { await p.getByRole("button", { name: "Build a plan" }).click(); await expect(p.getByRole("dialog")).toBeVisible(); });
        await page.getByRole("dialog").getByRole("button", { name: /^Start/ }).click();
        await expect(page.getByRole("dialog")).toHaveCount(0);
        const made = sent.filter(s => s.path === "templates").flatMap(s => s.body.exercises!.flatMap(e => e.sets));
        expect(made.length).toBeGreaterThan(0);
        // What the API asks of a cardio set.
        expect(made.every(s => s.distanceUnit === "Km" && !!s.duration)).toBe(true);
        expect(sent.find(s => s.path === "programs")!.body.weeks!.every(w => w.distances.length > 0)).toBe(true);
        expect(sent.find(s => s.path === "programs/p/start")!.body.raceId).toBe("half");
    });

    test("/races/tri (a course file)", async ({ page }, info) => {
        const sent = await mockRaces(page);
        // 10 km north, up and down again; a planned route, and one of the wrong length.
        const gpx = (km: number) => Buffer.from(`<gpx><rte>${Array.from({ length: 101 }, (_, i) => `<rtept lat="${51 + km * i / 100 / 111.195}" lon="3.7"><ele>${50 - Math.abs(50 - i)}</ele></rtept>`).join("")}</rte></gpx>`);
        const pick = async (km: number) => {
            const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.getByRole("button", { name: "Add the course" }).click()]);
            await chooser.setFiles({ name: "course.gpx", mimeType: "application/gpx+xml", buffer: gpx(km) });
        };
        await checkPage(page, "/races/tri", info, async () => {
            await pick(7);
            await expect(page.getByRole("alert")).toHaveText("This course is 7 km, the run is 10 km.");
            expect(sent).toHaveLength(0);
            await pick(10);
            await expect(page.getByText(/m of climbing/)).toBeVisible();
        });
        await expect(page.getByRole("alert")).toHaveCount(0);
        await page.getByRole("button", { name: "Remove course" }).click();
        await expect(page.getByRole("button", { name: "Add the course" })).toBeVisible();
    });

    test("/races/tri (a plan for three sports)", async ({ page }, info) => {
        await mockRaces(page);
        await checkPage(page, "/races/tri", info, async p => { await p.getByRole("button", { name: "Build a plan" }).click(); await expect(p.getByRole("dialog").getByRole("table")).toBeVisible(); });
    });

    test("/programs (a race plan of sixteen weeks)", async ({ page }, info) => {
        await mockRaces(page, { name: "Sea triathlon", raceId: "tri", startDate: day(-30), endDate: day(81), repeats: false, changes: [], id: "p",
            days: ["Tuesday", "Friday", "Sunday"].map(weekday => ({ weekday, templateId: "easy", longRun: weekday === "Sunday", fuelRehearsal: weekday === "Sunday", lighterLegs: false })),
            weeks: Array.from({ length: 16 }, (_, i) => ({ rir: null, repsDelta: 0, setDelta: 0, deload: i % 4 === 3, cardioKm: null, distances: ["Tuesday", "Friday", "Sunday"].map(weekday => ({ weekday, km: 5.5 })) })) });
        await checkPage(page, "/programs", info);
        await expect(page.getByText("5.5 km").first()).toBeVisible();
    });

    test("/races/past (add how it went)", async ({ page }, info) => {
        const sent = await mockRaces(page);
        await checkPage(page, "/races/past", info, async p => { await p.getByRole("button", { name: /^(Add your time|Change it)$/ }).click(); });
        const sheet = page.getByRole("dialog"), time = sheet.locator(".duration-input input");
        await time.nth(0).fill("0");
        await time.nth(1).fill("54");
        await time.nth(2).fill("30");
        await sheet.getByRole("radio", { name: "Good" }).check({ force: true });
        await sheet.getByRole("button", { name: "Save" }).click();
        await expect(page.getByText("54:30").first()).toBeVisible();
        expect(sent.at(-1)!.body).toMatchObject({ result: { seconds: 3270, feel: 4 } });
    });
});
