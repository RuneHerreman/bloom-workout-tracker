import { describe, expect, it } from "vitest";
import { manifest } from "../../pwa-manifest.ts";

describe("web app manifest", () => {
    it("has the fields browsers require to offer installation", () => {
        expect(manifest.name).toBe("Bloom");
        expect(manifest.short_name).toBe("Bloom");
        expect(manifest.start_url).toBe("/dashboard");
        expect(manifest.scope).toBe("/");
        expect(manifest.display).toBe("standalone");
        expect(manifest.background_color).toMatch(/^#[0-9a-f]{6}$/i);
        expect(manifest.theme_color).toMatch(/^#[0-9a-f]{6}$/i);
    });

    it("ships 192 and 512 icons plus a maskable 512", () => {
        const icons = manifest.icons ?? [];
        const has = (sizes: string, purpose: string) =>
            icons.some(i => i.sizes === sizes && (i.purpose ?? "any") === purpose && i.type === "image/png");
        expect(has("192x192", "any")).toBe(true);
        expect(has("512x512", "any")).toBe(true);
        expect(has("512x512", "maskable")).toBe(true);
    });
});
