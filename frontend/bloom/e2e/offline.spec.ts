import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { checkPage, pickDate } from "./helpers.ts";
import { settle } from "./layout.ts";
import { API_URL } from "../playwright.config.ts";

// Offline logging (#74). The app is already loaded when the connection drops (the e2e suite has no service worker), so
// these tests cover what Bloom itself does: a session from a template is saved on the device, syncs once when the
// connection is back, a retry the server already has creates no duplicate, and last time's values survive a cold start.
test.describe("offline logging", () => {
    // Logging a whole session, syncing it and then checking the page takes over half of the default 30 s, more on CI.
    test.describe.configure({ timeout: 90_000 });

    const needsSeed = (info: TestInfo) => test.skip(info.project.name.endsWith("-all-off"), "needs the seeded history and templates");

    const apiLogs = (page: Page) => page.context().request.get(`${API_URL}/api/logs`).then(r => r.json() as Promise<{ id: string; name: string }[]>);

    /** The cache the offline start reads (exercises, templates, past logs) is written a moment after sign-in. */
    async function waitForOfflineCache(page: Page) {
        await expect.poll(() => page.evaluate(() => new Promise<string[]>(resolve => {
            const open = indexedDB.open("bloom-offline");
            open.onerror = () => resolve([]);
            open.onsuccess = () => {
                const db = open.result;
                if (!db.objectStoreNames.contains("cache")) return resolve([]);
                const keys = db.transaction("cache").objectStore("cache").getAllKeys();
                keys.onsuccess = () => resolve(keys.result.map(String).sort());
                keys.onerror = () => resolve([]);
            };
        })), { timeout: 20_000 }).toEqual(expect.arrayContaining(["exercises", "logs", "templates"]));
    }

    /** The sync badge on the open log (not the toast, which repeats the workout's name). */
    const syncBadge = (page: Page, text: string) => page.locator(".log-detail-meta .sync-badge").getByText(text, { exact: true });

    async function startFromTemplate(page: Page, name: string) {
        await page.keyboard.press("Control+k");
        await page.getByRole("button", { name: /^Push \d/ }).click();
        await page.getByRole("textbox", { name: "Workout name" }).fill(name);
        // Long ago, so these sessions never change the dashboard and insights numbers other tests look at in parallel.
        await pickDate(page, page.getByLabel("Workout date"), "2019-03-04");
    }

    /** What the grey placeholders of the first set of the first exercise show. */
    const firstSetPlaceholders = (page: Page) => page.evaluate(() => {
        const row = document.querySelector(".set-row");
        return [...(row?.querySelectorAll("input") ?? [])].map(i => i.placeholder);
    });

    /** Types reps and weight into every set that is still empty, like logging a session. */
    async function logSets(page: Page) {
        const reps = page.locator('.set-row input[aria-label$=", reps"]');
        const weights = page.locator('.set-row input[aria-label$=", weight in kg"]');
        for (let i = 0; i < await reps.count(); i++) {
            await reps.nth(i).fill("8");
            await weights.nth(i).fill("60");
        }
    }

    // The shortcut, because the Save button is in a sticky bar on some viewports and in the header on others.
    async function save(page: Page) {
        await page.keyboard.press("Control+s");
    }

    /** Deletes what a test logged. A session still waiting in the outbox is sent first, so it can't appear after the clean-up. */
    async function cleanUp(page: Page, name: string) {
        await expect.poll(async () => (await apiLogs(page)).some(l => l.name === name), { timeout: 15_000 }).toBe(true).catch(() => {});
        for (const log of (await apiLogs(page)).filter(l => l.name === name))
            await page.context().request.delete(`${API_URL}/api/logs/${log.id}`);
    }

    test("/logbook (offline: saved on device)", async ({ page, context }, info) => {
        needsSeed(info);
        const name = `Offline ${info.project.name} ${Date.now()}`;
        try {
            await checkPage(page, "/logbook", info, async p => {
                await waitForOfflineCache(p);
                await context.setOffline(true);
                await startFromTemplate(p, name);
                await logSets(p);
                await save(p);
                await expect(syncBadge(p, "Saved on device")).toBeVisible();
            });
            expect((await apiLogs(page)).filter(l => l.name === name)).toHaveLength(0);
        } finally {
            await context.setOffline(false);
            await cleanUp(page, name);
        }
    });

    test("/logbook (offline: synced)", async ({ page, context }, info) => {
        needsSeed(info);
        const name = `Replayed ${info.project.name} ${Date.now()}`;
        try {
            await checkPage(page, "/logbook", info, async p => {
                await waitForOfflineCache(p);
                await context.setOffline(true);
                await startFromTemplate(p, name);
                await logSets(p);
                await save(p);
                await expect(syncBadge(p, "Saved on device")).toBeVisible();
                await context.setOffline(false);
                await expect(syncBadge(p, "Synced")).toBeVisible({ timeout: 15_000 });
            });
            expect((await apiLogs(page)).filter(l => l.name === name)).toHaveLength(1);
        } finally {
            await context.setOffline(false);
            await cleanUp(page, name);
        }
    });

    // The server got the request but the answer was lost: the replay must not log the session twice.
    test("/logbook (retried sync does not duplicate)", async ({ page }, info) => {
        needsSeed(info);
        const name = `Retried ${info.project.name} ${Date.now()}`;
        let created = 0;
        try {
            await page.goto("/logbook");
            await settle(page);
            await waitForOfflineCache(page);
            await page.route(url => url.pathname.endsWith("/api/logs"), async (route, request) => {
                if (request.method() !== "POST") return route.fallback();
                await route.fetch();   // the server saves it...
                created++;
                await route.abort("connectionreset");   // ...but the browser never hears about it
            });
            await startFromTemplate(page, name);
            await logSets(page);
            await save(page);
            await expect(syncBadge(page, "Saved on device")).toBeVisible();
            expect((await apiLogs(page)).filter(l => l.name === name)).toHaveLength(1);

            await page.unrouteAll({ behavior: "ignoreErrors" });
            await page.evaluate(() => window.dispatchEvent(new Event("online")));
            await expect(syncBadge(page, "Synced")).toBeVisible({ timeout: 15_000 });

            expect(created).toBe(1);
            expect((await apiLogs(page)).filter(l => l.name === name)).toHaveLength(1);
        } finally {
            await cleanUp(page, name);
        }
    });

    // After a refresh with no connection the logbook, templates and exercises come from the device.
    test("/logbook (offline: last session as placeholders)", async ({ page }, info) => {
        needsSeed(info);
        await page.goto("/logbook");
        await settle(page);
        await waitForOfflineCache(page);
        await page.keyboard.press("Control+k");
        await page.getByRole("button", { name: /^Push \d/ }).click();
        await expect(page.locator(".set-row").first()).toBeVisible();
        const online = await firstSetPlaceholders(page);
        expect(online.some(p => /\d/.test(p)), "the seeded history should give placeholders").toBe(true);

        // Nothing from the API gets through any more; the app itself still loads.
        await page.route(url => url.pathname.startsWith("/api/"), route => route.abort("internetdisconnected"));
        await page.reload();
        await settle(page);   // the logbook has read the cached history (the unsaved draft above is simply replaced)
        await startFromTemplate(page, "Offline placeholders");

        await expect(page.locator(".set-row").first()).toBeVisible();
        expect(await firstSetPlaceholders(page)).toEqual(online);
    });
});
