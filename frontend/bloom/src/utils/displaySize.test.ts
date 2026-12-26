import { describe, expect, it } from "vitest";
import { roomFor, sizeForScreen } from "./displaySize.ts";

describe("display size", () => {
    it.each([
        [390, 844, 100], [768, 1024, 100], [1440, 900, 100],
        [1920, 1080, 110], [2560, 1440, 150], [3840, 2160, 200],
        [3440, 1440, 150], [2560, 1080, 110],
    ])("a %i × %i screen starts at the size that fills it", (w, h, size) => {
        expect(sizeForScreen(w, h)).toBe(size);
    });

    it("leaves the layout as much room as it has at its narrowest", () => {
        expect(roomFor(2560)).toBeGreaterThanOrEqual(150);
        expect(roomFor(1920)).toBeGreaterThanOrEqual(110);
        expect(roomFor(1301)).toBe(100);
        expect(roomFor(320)).toBe(100);
    });

    it.each([[2560, 150], [1920, 110], [3840, 200], [1440, 100]])("zooming in never makes a %i wide window at %i%% smaller", (width, size) => {
        let before = 0;
        for (let zoom = 1; zoom <= 5; zoom += 0.05) {
            const seen = zoom * Math.min(size, roomFor(width / zoom));
            expect(seen).toBeGreaterThanOrEqual(before - zoom); // whole percents: at most one of them lost to rounding
            before = Math.max(before, seen);
        }
    });
});
