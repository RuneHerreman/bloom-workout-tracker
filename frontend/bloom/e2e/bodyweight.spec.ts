import { expect, test } from "@playwright/test";
import { checkPage } from "./helpers.ts";
import { API_URL } from "../playwright.config.ts";

// Bodyweight exercises (#157): added or assisted, by tap (+ / −, touch screens) and by keyboard, down to 320 px.
test.describe("bodyweight exercises", () => {
    // At 110% too: a small window on a big screen, where saving scrolls the refusal out of sight.
    for (const size of ["", "110"]) test(`/logbook (added and assisted weight, and the refusal${size && `, display size ${size}%`})`, async ({ page }, info) => {
        if (size) await page.addInitScript(s => localStorage.setItem("bloom.displaySize", s), size);
        const res = await page.request.get(`${API_URL}/api/exercises`);
        const pullUp = ((await res.json()) as { id: string; name: string }[]).find(e => e.name === "Pull Up");
        expect(pullUp, "seeded Pull Up").toBeTruthy();
        let saves = 0;
        await page.route(url => url.pathname.includes("/api/logs"), async route => {
            if (route.request().method() !== "GET") { saves++; return route.abort(); }
            if (!new URL(route.request().url()).pathname.endsWith("/api/logs")) return route.continue();
            return route.fulfill({ json: [{
                id: "00000000-0000-0000-0000-0000000000c7", userId: "00000000-0000-0000-0000-000000000001", name: "E2E bodyweight",
                loggedAt: new Date(Date.now() + 3_600_000).toISOString(), note: null, sessionRpe: null,
                exercises: [{ exerciseId: pullUp!.id, order: 1, note: null, gear: [], gpxData: null, sets: [
                    { type: "Strength", order: 1, marker: null, reps: 8, rir: null, weight: 10, weightUnit: "Kg", duration: null, distance: null, distanceUnit: null, loadKg: 90 },
                ] }],
            }] });
        });
        await checkPage(page, "/logbook", info, async p => {
            await p.locator(".sidebar-card", { hasText: "E2E bodyweight" }).click();
            const sign = p.locator(".weight-sign");
            const amount = p.locator(".bodyweight-cell input");
            await expect(amount).toHaveValue("10");

            // With a mouse there is no + to tap: the − is typed.
            if (await sign.isVisible()) {
                await expect(sign).toHaveAccessibleName(/added weight, switch to assisted/);
                await sign.click();
            } else await amount.press("-");
            await expect(sign).toHaveAccessibleName(/assisted, switch to added weight/);
            const box = (await sign.boundingBox())!;
            expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(24);

            // The amount is readable: it fits its field.
            await amount.fill("102.5");
            expect(await amount.evaluate(e => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);

            // Keyboard: + and − choose the side, whatever the cursor does.
            await amount.press("+");
            await expect(sign).not.toHaveClass(/assisted/);
            await amount.press("-");
            await expect(sign).toHaveAccessibleName(/assisted/);
            await expect(amount).toHaveValue("102.5");

            // More help than there is body weight: refused, and the reason is on screen where Save is.
            await amount.fill("500");
            await p.getByRole("button", { name: /^Save( changes)?$/ }).first().click();
            await expect(p.locator(".error-banner").filter({ hasText: "leaves nothing to lift" }).last()).toBeInViewport();
            expect(saves).toBe(0);
        });
    });
});
