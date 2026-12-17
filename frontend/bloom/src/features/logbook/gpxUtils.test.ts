import { describe, it, expect } from "vitest";
import { prefillSetFromGpx } from "./gpxUtils.ts";

const stats = { distanceKm: 17.9634, elevationGainM: 1533, durationMs: (1 * 3600 + 58 * 60 + 7) * 1000 };
const empty = { distance: null, distanceUnit: null, duration: null };

describe("prefillSetFromGpx", () => {
    it("fills empty distance and duration", () => {
        expect(prefillSetFromGpx(empty, stats)).toEqual({ distance: 17.96, distanceUnit: "km", duration: "01:58:07" });
    });

    it("keeps fields the user already filled in", () => {
        const set = { distance: 5, distanceUnit: "km", duration: null };
        expect(prefillSetFromGpx(set, stats)).toEqual({ distance: 5, distanceUnit: "km", duration: "01:58:07" });
    });

    it("lets the track's distance replace a typed one when asked, in the set's unit", () => {
        expect(prefillSetFromGpx({ distance: 5, distanceUnit: "km", duration: null }, stats, true).distance).toBe(17.96);
        expect(prefillSetFromGpx({ distance: 5, distanceUnit: "Miles", duration: null }, stats, true)).toMatchObject({ distance: 11.16, distanceUnit: "Miles" });
    });

    it("leaves fields empty when the track has no data for them", () => {
        expect(prefillSetFromGpx(empty, { distanceKm: 0, elevationGainM: 0, durationMs: 0 })).toEqual(empty);
    });
});
