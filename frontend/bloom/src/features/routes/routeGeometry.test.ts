import { describe, it, expect } from "vitest";
import {
    decodePolyline, decodeRoutes, encodePolyline, formatPace, routeAreas, routesNear, uniqueTiles, type LatLon,
} from "./routeGeometry.ts";
import { fakeRoute } from "./routeTestData.ts";

describe("polyline codec", () => {
    it("decodes the reference example from Google's documentation", () => {
        const c = decodePolyline("_p~iF~ps|U_ulLnnqC_mqNvxq`@");
        expect([...c]).toEqual([38.5, -120.2, 40.7, -120.95, 43.252, -126.453]);
    });

    it("round-trips at precision 5", () => {
        const pts: LatLon[] = [[51.05012, 3.72011], [51.05234, 3.71987], [50.99999, 3.80001]];
        expect([...decodePolyline(encodePolyline(pts))]).toEqual(pts.flat());
    });

    it("drops tracks with fewer than two points", () => {
        const one = { ...fakeRoute(1), polyline: encodePolyline([[51, 3]]) };
        expect(decodeRoutes([one, fakeRoute(2)])).toHaveLength(1);
    });
});

describe("routesNear", () => {
    const routes = decodeRoutes([
        { ...fakeRoute(1), polyline: encodePolyline([[51.0, 3.7], [51.0, 3.72]]) },
        { ...fakeRoute(2), polyline: encodePolyline([[51.0, 3.7], [51.0, 3.72]]) },
        { ...fakeRoute(3), polyline: encodePolyline([[51.01, 3.7], [51.01, 3.72]]) },
    ]);

    it("lists every route passing the point, not just one", () => {
        expect(routesNear(routes, [51.0001, 3.71], 30).map(r => r.id).sort()).toEqual([routes[0].id, routes[1].id].sort());
    });

    it("ignores routes beyond the tolerance and finds the neighbour", () => {
        expect(routesNear(routes, [51.005, 3.71], 30)).toHaveLength(0);
        expect(routesNear(routes, [51.0099, 3.71], 30)).toHaveLength(1);
    });
});

describe("uniqueTiles and areas", () => {
    it("counts a long straight segment as every tile it crosses", () => {
        const r = decodeRoutes([{ ...fakeRoute(1), polyline: encodePolyline([[51.0, 3.0], [51.0, 3.2]]) }]);
        // 0.2 degrees of longitude is about 14 km: nine or ten zoom-14 tiles, not the two endpoints.
        expect(uniqueTiles(r)).toBeGreaterThanOrEqual(9);
    });

    it("counts overlapping routes once", () => {
        const a = decodeRoutes([fakeRoute(1), fakeRoute(1)]);
        expect(uniqueTiles(a)).toBe(uniqueTiles(a.slice(0, 1)));
    });

    it("groups starts by place, busiest first", () => {
        const routes = decodeRoutes([
            fakeRoute(1), fakeRoute(2), fakeRoute(3),
            fakeRoute(4, [48.85, 2.35]),
        ]);
        const areas = routeAreas(routes);
        expect(areas.map(a => a.count)).toEqual([3, 1]);
    });
});

describe("formatPace", () => {
    it("formats minutes per km", () => expect(formatPace(55, 10)).toBe("5:30 /km"));
    it("is empty without a duration or for tiny distances", () => {
        expect(formatPace(null, 10)).toBeNull();
        expect(formatPace(5, 0.1)).toBeNull();
    });
});
