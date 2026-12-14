import { describe, it, expect } from "vitest";
import type { LoggedWorkout } from "../logbook/api.ts";
import { NO_FILTERS, activityMeta, applyFilters, filterOptions, type RouteFilters } from "./routeFilters.ts";
import { decodeRoutes, encodePolyline } from "./routeGeometry.ts";

const track = encodePolyline([[51, 3], [51.01, 3.01]]);
const route = (id: string, sport: string, startedAt: string, km: number) =>
    ({ workoutId: id, startedAt, sport, distanceM: km * 1000, polyline: track, exerciseOrder: 0 });

const routes = decodeRoutes([
    route("a", "Run", "2026-03-10T08:00:00Z", 5),
    route("b", "Run", "2025-05-01T08:00:00Z", 12),
    route("c", "Ride", "2026-04-02T08:00:00Z", 40),
]);

const log = (id: string, gear: string[], duration: string): LoggedWorkout => ({
    id, userId: "u", loggedAt: "2026-03-10T08:00:00Z", name: `Log ${id}`, note: null,
    exercises: [{
        exerciseId: "e", order: 0, gpxData: null, gear,
        sets: [{ type: "Cardio", order: 0, duration, distance: 5, distanceUnit: "km", reps: null, weight: null, weightUnit: null, rir: null }],
    }],
});

const meta = activityMeta([log("a", ["Pegasus"], "00:25:00"), log("b", ["Vaporfly"], "01:00:00")]);
const filter = (patch: Partial<RouteFilters>) => applyFilters(routes, { ...NO_FILTERS, ...patch }, meta, new Date("2026-06-01T00:00:00Z")).map(r => r.workoutId).sort();

describe("applyFilters", () => {
    it("keeps everything with no filters", () => expect(filter({})).toEqual(["a", "b", "c"]));
    it("filters by sport, ignoring case", () => expect(filter({ sport: "run" })).toEqual(["a", "b"]));
    it("filters on Run + 2026", () => expect(filter({ sport: "Run", period: "2026" })).toEqual(["a"]));
    it("last 12 months", () => expect(filter({ period: "12m" })).toEqual(["a", "c"]));
    it("custom range is inclusive of both days", () =>
        expect(filter({ period: "custom", from: "2026-03-10", to: "2026-04-02" })).toEqual(["a", "c"]));
    it("distance bounds", () => expect(filter({ minKm: "6", maxKm: "20" })).toEqual(["b"]));
    it("gear from the logbook", () => expect(filter({ gear: "Pegasus" })).toEqual(["a"]));
});

describe("activityMeta and options", () => {
    it("sums cardio minutes and collects gear", () => {
        expect(meta.get("a")).toEqual({ name: "Log a", gear: ["Pegasus"], minutes: 25 });
    });

    it("offers only values that exist, newest year first", () => {
        expect(filterOptions(routes, meta)).toEqual({ sports: ["Ride", "Run"], years: [2026, 2025], gear: ["Pegasus", "Vaporfly"] });
    });
});
