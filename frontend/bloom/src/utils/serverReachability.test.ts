import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchFromServer } from "../assets/js/data/apiClient.ts";
import { isServerReachable, setServerReachable } from "./serverReachability.ts";

afterEach(() => {
    setServerReachable(true);
    vi.unstubAllGlobals();
});

describe("server reachability", () => {
    it("flags the server unreachable when the connection is refused, and clears it at the next answer", async () => {
        vi.stubGlobal("navigator", { onLine: true });
        vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
        await expect(fetchFromServer("food", "GET")).rejects.toMatchObject({ unreachable: true });
        expect(isServerReachable()).toBe(false);

        vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("{}", { status: 200 })));
        await fetchFromServer("food", "GET");
        expect(isServerReachable()).toBe(true);
    });

    it("leaves the offline behaviour alone: no flag while the browser reports offline", async () => {
        vi.stubGlobal("navigator", { onLine: false });
        vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
        await expect(fetchFromServer("food", "GET")).rejects.toMatchObject({ unreachable: true });
        expect(isServerReachable()).toBe(true);
    });

    it("treats an error response as reachable", async () => {
        vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ detail: "no" }), { status: 500 })));
        await expect(fetchFromServer("food", "GET")).rejects.toMatchObject({ status: 500 });
        expect(isServerReachable()).toBe(true);
    });
});
