// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import { parseGpx, parseGpxTrackPoints } from "./gpxUtils.ts";
import fixture from "../../../../../tests/Fixtures/run-with-hr.gpx?raw";

// The server calculates the same numbers when a route is saved (Bloom.Application.Routes.RouteAnalyzer).
// tests/UnitTests/Application/Routes/RouteAnalyzerTests.cs runs over the same fixture and pins the same values:
// if one side's maths changes, the other test fails and the two can't drift apart unnoticed.
describe("GPX fixture shared with the server", () => {
    it("gives the numbers the server's RouteAnalyzer is tested against", () => {
        const stats = parseGpx(fixture)!;
        const hrs = parseGpxTrackPoints(fixture).map(p => p.hr).filter((v): v is number => v !== undefined);

        expect(stats.distanceKm).toBeCloseTo(10.446, 3);
        expect(stats.elevationGainM).toBeCloseTo(125.6, 1);
        expect(stats.durationMs).toBe(3_596_000);
        expect(hrs.reduce((a, b) => a + b, 0) / hrs.length).toBeCloseTo(147.497, 2);
        expect(Math.max(...hrs)).toBe(178);
    });
});
