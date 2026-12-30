import { expect, test } from "@playwright/test";
import { checkPage, isWorkoutList } from "./helpers.ts";
import { API_URL } from "../playwright.config.ts";

// A FIT file on a log (#398). Reading one is the server's job (FitReaderTests); here its answer is mocked, the file is only a header.
test.describe("FIT file", () => {
    test("/logbook (a file that is logged already goes to that log)", async ({ page }, info) => {
        test.skip(info.project.name.endsWith("-all-off"), "cardio is off");
        const cardio = ((await (await page.request.get(`${API_URL}/api/exercises`)).json()) as { id: string; type: string }[]).find(e => e.type === "Cardio")!.id;
        const log = (n: number, name: string) => ({
            id: `00000000-0000-4000-8000-00000000000${n}`, userId: "u", loggedAt: new Date(Date.now() - n * 86_400_000).toISOString(), name, note: null, sessionRpe: null, kind: "Workout",
            exercises: [{ exerciseId: cardio, order: 1, gpxData: null, note: null, gear: [], group: null,
                sets: [{ type: "Cardio", order: 1, reps: null, weight: null, weightUnit: null, rir: null, duration: "01:00:00", distance: 20, distanceUnit: "Km", marker: null }] }],
        });
        const logs = [log(1, "Evening ride"), log(2, "Sunday ride")];
        await page.route(url => url.pathname.endsWith("/api/logs"), (route, request) => route.fulfill({ json: isWorkoutList(new URL(request.url())) ? logs : [] }));
        await page.route(url => /\/api\/logs\/[^/]+$/.test(url.pathname), (route, request) => route.fulfill({ json: logs.find(l => request.url().includes(l.id)) }));
        await page.route(url => url.pathname.endsWith("/api/routes/files"), route => route.fulfill({ json: {
            file: "AAAA", startedAt: logs[1].loggedAt, distanceM: 20_000, elapsedSeconds: 3600, elevationGainM: 120, polyline: null,
            loggedAs: [{ workoutId: logs[1].id, name: "Sunday ride", loggedAt: logs[1].loggedAt, canAdd: true, sameFile: false }],
        } }));
        // Asked for a new log only: on a saved one the choice is made. A session from a template is the shortest way to one.
        const template = { id: "00000000-0000-4000-8000-0000000000a1", userId: "u", name: "E2E ride", exercises: [{ exerciseId: cardio, order: 1, note: null, gear: [], group: null,
            sets: [{ type: "Cardio", order: 1, reps: null, rir: null, duration: "01:00:00", distance: 20, distanceUnit: "Km" }] }] };
        await page.route(url => url.pathname.endsWith("/api/templates"), route => route.fulfill({ json: [template] }));
        await page.route(url => /\/api\/templates\/[^/]+\/plan$/.test(url.pathname), route => route.fulfill({ status: 404, json: {} }));
        const added: string[] = [];
        await page.route(url => /\/api\/routes\/[^/]+\/file$/.test(url.pathname), (route, request) => {
            if (request.method() === "OPTIONS") return route.fallback();
            added.push(request.url());
            return route.fulfill({ status: 204 });
        });
        await checkPage(page, "/logbook", info, async p => {
            await expect(p.locator(".sidebar-card", { hasText: "Evening ride" })).toBeAttached();
            await expect(async () => {
                await p.keyboard.press("Control+k");
                await expect(p.getByRole("dialog", { name: "Log a workout" })).toBeVisible({ timeout: 1000 });
            }).toPass();
            await p.getByRole("button", { name: "E2E ride" }).click();
            const skip = p.getByRole("button", { name: "Skip" });
            await expect(skip.or(p.getByRole("button", { name: "Attach file" })).first()).toBeVisible();
            if (await skip.isVisible()) await skip.click();
            await p.locator('input[type="file"][accept*=".fit"]').first().setInputFiles({
                name: "ride.fit", mimeType: "application/octet-stream", buffer: Buffer.from([14, 32, 0, 0, 0, 0, 0, 0, 0x2e, 0x46, 0x49, 0x54, 0, 0]) });
            await expect(p.getByRole("dialog", { name: "Already logged?" }).getByText("Sunday ride")).toBeVisible();
        });
        await page.getByRole("button", { name: "Add to that log" }).click();
        await expect(page.getByText("File added to Sunday ride")).toBeVisible();
        expect(added).toEqual([expect.stringContaining(logs[1].id)]);
    });
});
