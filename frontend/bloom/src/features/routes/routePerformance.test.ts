import { describe, it, expect } from "vitest";
import { NO_FILTERS, applyFilters } from "./routeFilters.ts";
import { decodeRoutes, mergeBounds, routeAreas, routesNear, uniqueTiles } from "./routeGeometry.ts";
import { fakeRoute } from "./routeTestData.ts";

// "Given 300 activities when I open the explorer then it renders in under 2 s": the canvas pass itself is
// one stroke per route; everything around it (decoding, filtering, counts, hit-testing) is checked here.
describe("300 activities", () => {
    const data = Array.from({ length: 300 }, (_, i) => fakeRoute(i, [51.05 + (i % 7) * 0.002, 3.72 + (i % 5) * 0.002]));

    it("decodes, filters and counts well inside the budget", () => {
        const t0 = performance.now();
        const routes = decodeRoutes(data);
        const filtered = applyFilters(routes, { ...NO_FILTERS, sport: "Run", period: "2025" }, new Map());
        uniqueTiles(routes);
        routeAreas(routes);
        mergeBounds(routes.map(r => r.bounds));
        const ms = performance.now() - t0;
        expect(routes).toHaveLength(300);
        expect(filtered.length).toBeGreaterThan(0);
        expect(ms).toBeLessThan(500);
    });

    it("hit-tests a click against every route in a few milliseconds", () => {
        const routes = decodeRoutes(data);
        const t0 = performance.now();
        for (let i = 0; i < 50; i++) routesNear(routes, [51.06, 3.73], 20);
        expect((performance.now() - t0) / 50).toBeLessThan(20);
    });
});
