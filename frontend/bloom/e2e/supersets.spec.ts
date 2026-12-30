import { expect, test, type Page } from "@playwright/test";
import { checkPage, isWorkoutList } from "./helpers.ts";
import { API_URL } from "../playwright.config.ts";

// Supersets and circuits (#75). The API answers are mocked with a superset (A1 curl, A2 pushdown) between normal exercises,
// built from three real exercises of the catalogue so names and types are right.
test.describe("supersets", () => {
    // With a mouse it's the chain between two cards, on touch a "Superset" button in the card.
    const linkName = /^Superset( with next)?$/;

    async function threeExercises(page: Page) {
        const res = await page.request.get(`${API_URL}/api/exercises`);
        const strength = ((await res.json()) as { id: string; type: string }[]).filter(e => e.type === "Strength").slice(0, 3);
        expect(strength.length).toBe(3);
        return strength.map(e => e.id);
    }
    const strengthSet = (order: number) => ({ type: "Strength", order, reps: 10, weight: 20, weightUnit: "Kg", rir: null, duration: null, distance: null, distanceUnit: null, marker: null });
    const plannedSet = (order: number) => ({ type: "Strength", order, reps: 10, duration: null, distance: null, distanceUnit: null });
    /** Prepends `extra` to the list the API answers with, so the real user's data stays around it. */
    async function prepend(page: Page, matches: (url: URL) => boolean, extra: unknown) {
        await page.route(matches, async route => {
            if (route.request().method() !== "GET") return route.continue();
            const list = (await (await route.fetch()).json()) as unknown[];
            return route.fulfill({ json: [extra, ...list] });
        });
    }

    test("/templates (link two exercises as a superset)", async ({ page }, info) => {
        const [squat, curl, pushdown] = await threeExercises(page);
        await prepend(page, url => url.pathname.endsWith("/api/templates"), {
            id: "00000000-0000-0000-0000-0000000000a1", userId: "00000000-0000-0000-0000-000000000001", name: "E2E superset template",
            exercises: [squat, curl, pushdown].map((exerciseId, i) => ({ exerciseId, order: i + 1, note: null, gear: [], group: null, sets: [plannedSet(1), plannedSet(2)] })),
        });
        await checkPage(page, "/templates", info, async p => {
            await p.locator(".sidebar-card", { hasText: "E2E superset template" }).click();
            await expect(p.locator(".exercise-group-label")).toHaveCount(0);

            // Link the 2nd and 3rd exercise: they read A1 / A2 and a line joins them.
            await p.locator(".exercise-card").nth(1).getByRole("button", { name: linkName }).click();
            await expect(p.locator(".exercise-group-label")).toHaveText(["A1", "A2"]);
            await expect(p.locator(".exercise-card.in-group")).toHaveCount(2);
            await expect(p.locator(".exercise-card").nth(0).locator(".exercise-group-label")).toHaveCount(0);
            await expect(p.getByRole("button", { name: "Save", exact: true }).first()).toBeEnabled();

            // The exercise above can join too (a circuit), and cutting the links makes everything normal again.
            await p.locator(".exercise-card").nth(0).getByRole("button", { name: linkName }).click();
            await expect(p.locator(".exercise-group-label")).toHaveText(["A1", "A2", "A3"]);
            await p.locator(".exercise-card").nth(1).getByRole("button", { name: "Unlink circuit" }).click();
            await expect(p.locator(".exercise-group-label")).toHaveText(["A1", "A2"]);
            await p.locator(".exercise-card").nth(0).getByRole("button", { name: "Unlink superset" }).click();
            await expect(p.locator(".exercise-group-label")).toHaveCount(0);
            await p.locator(".exercise-card").nth(1).getByRole("button", { name: linkName }).click();
            await expect(p.locator(".exercise-group-label")).toHaveText(["A1", "A2"]);
        });
    });

    test("/logbook (superset: finishing A1 set 1 moves to A2 set 1)", async ({ page }, info) => {
        const [squat, curl, pushdown] = await threeExercises(page);
        const exercise = (exerciseId: string, order: number, group: { letter: string; position: number } | null) =>
            ({ exerciseId, order, gpxData: null, note: null, gear: [], group, sets: [strengthSet(1), strengthSet(2)] });
        await prepend(page, isWorkoutList, {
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
