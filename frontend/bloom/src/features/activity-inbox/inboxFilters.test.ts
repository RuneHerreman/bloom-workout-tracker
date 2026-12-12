import { describe, expect, it } from "vitest";
import type { InboxActivityData } from "./api.ts";
import { NO_FILTERS, activeCount, available, matches, toggle } from "./inboxFilters.ts";

const NOW = new Date("2026-12-12T12:00:00Z").getTime();
const item = (o: Partial<InboxActivityData>): InboxActivityData => ({
    id: "1", source: "google-health", name: "Run", exercise: "Outdoor Run", category: "running", startedAt: "2026-12-11T07:00:00Z",
    durationMinutes: 35, distanceKm: 6, avgHeartRate: 148, kcal: 380, overlaps: [], ...o,
});

describe("matches", () => {
    it("lets everything through without filters", () => {
        expect(matches(item({}), NO_FILTERS, NOW)).toBe(true);
    });

    it("narrows by kind, source and length", () => {
        expect(matches(item({}), { ...NO_FILTERS, kinds: ["strength"] }, NOW)).toBe(false);
        expect(matches(item({}), { ...NO_FILTERS, sources: ["strava"] }, NOW)).toBe(false);
        expect(matches(item({}), { ...NO_FILTERS, minMinutes: 40 }, NOW)).toBe(false);
        expect(matches(item({}), { ...NO_FILTERS, minMinutes: 30, maxMinutes: 40 }, NOW)).toBe(true);
    });

    it("narrows by date range, distance, overlap and heart rate", () => {
        expect(matches(item({ startedAt: "2026-11-01T07:00:00Z" }), { ...NO_FILTERS, range: "30" }, NOW)).toBe(false);
        expect(matches(item({ startedAt: "2026-12-10T07:00:00Z" }), { ...NO_FILTERS, range: "7" }, NOW)).toBe(true);
        expect(matches(item({ distanceKm: 2 }), { ...NO_FILTERS, minKm: 5 }, NOW)).toBe(false);
        expect(matches(item({}), { ...NO_FILTERS, overlapsOnly: true }, NOW)).toBe(false);
        expect(matches(item({ avgHeartRate: null }), { ...NO_FILTERS, hasHeartRate: true }, NOW)).toBe(false);
    });
});

describe("available and activeCount", () => {
    it("offers only what could separate the items", () => {
        const a = available([item({}), item({ id: "2", category: "strength", distanceKm: 0, avgHeartRate: null })]);
        expect(a.kinds).toEqual(["running", "strength"]);
        expect(a.sources).toEqual(["google-health"]);
        expect(a.hasOverlaps).toBe(false);
        expect(a.hasDistance).toBe(true);
    });

    it("counts a length range once", () => {
        expect(activeCount({ ...NO_FILTERS, minMinutes: 10, maxMinutes: 50, kinds: ["running"] })).toBe(2);
    });

    it("toggles a value", () => {
        expect(toggle(["a"], "b")).toEqual(["a", "b"]);
        expect(toggle(["a", "b"], "a")).toEqual(["b"]);
    });
});
