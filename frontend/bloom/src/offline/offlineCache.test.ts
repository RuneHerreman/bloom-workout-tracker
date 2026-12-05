import { describe, expect, it } from "vitest";
import { createOfflineCache } from "./offlineCache.ts";
import { createMemoryStore } from "./offlineStore.ts";

const unreachable = { failure: true, unreachable: true, error: "offline" };

describe("offline cache", () => {
    it("remembers good answers and serves them when the server can't be reached", async () => {
        const store = createMemoryStore();
        const cache = createOfflineCache(store);
        const online = await cache.withFallback("exercises", async () => [{ id: "bench" }]);
        await new Promise(r => setTimeout(r, 0));

        const offline = await cache.withFallback("exercises", async () => { throw unreachable; });

        expect(online).toEqual([{ id: "bench" }]);
        expect(offline).toEqual([{ id: "bench" }]);
    });

    it("stores the slimmed-down value when asked (logs without their GPX tracks)", async () => {
        const store = createMemoryStore();
        const cache = createOfflineCache(store);
        await cache.withFallback("logs", async () => [{ id: "a", gpx: "<big/>" }], logs => logs.map(l => ({ id: l.id, gpx: null })));
        await new Promise(r => setTimeout(r, 0));

        expect(await cache.withFallback("logs", async () => { throw unreachable; })).toEqual([{ id: "a", gpx: null }]);
    });

    it("rethrows when offline with nothing remembered", async () => {
        const cache = createOfflineCache(createMemoryStore());

        await expect(cache.withFallback("templates", async () => { throw unreachable; })).rejects.toBe(unreachable);
    });

    it("never hides a real server error behind old data", async () => {
        const cache = createOfflineCache(createMemoryStore());
        await cache.withFallback("templates", async () => [{ id: "t" }]);
        await new Promise(r => setTimeout(r, 0));
        const serverError = { failure: true, status: 500, error: "boom" };

        await expect(cache.withFallback("templates", async () => { throw serverError; })).rejects.toBe(serverError);
    });

    it("clear forgets everything", async () => {
        const cache = createOfflineCache(createMemoryStore());
        await cache.withFallback("me", async () => ({ id: "u" }));
        await new Promise(r => setTimeout(r, 0));

        await cache.clear();

        await expect(cache.withFallback("me", async () => { throw unreachable; })).rejects.toBe(unreachable);
    });
});
