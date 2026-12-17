import { describe, expect, it } from "vitest";
import type { Streams } from "./activityData.ts";
import {
    availableMetrics, buildSegments, COLOUR_SCALES, heartRateScale, defaultMetric, describeValue, gradeSeries, metricInfo,
    metricValues, normalise, rampColour, sequentialScale, valueRange,
} from "./routeColour.ts";
import { zoneColour } from "../zones/zones.ts";

function streams(over: Partial<Streams> = {}): Streams {
    const n = 40;
    return {
        workoutId: "w", sport: "run", startedAt: "2026-01-01T00:00:00Z",
        stats: { distanceM: 3900, elapsedSeconds: 1200, movingSeconds: 1200, elevationGainM: null, elevationLossM: null, avgHr: null, maxHr: null, avgCadence: null, avgPowerW: null },
        count: n,
        distanceM: Array.from({ length: n }, (_, i) => i * 100),
        timeS: Array.from({ length: n }, (_, i) => i * 30),
        lat: Array.from({ length: n }, (_, i) => 50 + i * 0.001),
        lon: Array.from({ length: n }, () => 4),
        eleM: null, hr: null, cadence: null, powerW: null, speedMps: null,
        ...over,
    };
}

describe("rampColour", () => {
    it("hits the first and last stop and interpolates between", () => {
        expect(rampColour(["#000000", "#ffffff"], 0)).toBe("#000000");
        expect(rampColour(["#000000", "#ffffff"], 1)).toBe("#ffffff");
        expect(rampColour(["#000000", "#ffffff"], 0.5)).toBe("#808080");
    });
    it("clamps out-of-range and NaN positions", () => {
        expect(rampColour(["#000000", "#ffffff"], 5)).toBe("#ffffff");
        expect(rampColour(["#000000", "#ffffff"], NaN)).toBe("#000000");
    });
});

describe("normalise", () => {
    it("maps the range to 0..1 and clamps", () => {
        expect(normalise(100, { min: 100, max: 200 })).toBe(0);
        expect(normalise(300, { min: 100, max: 200 })).toBe(1);
    });
    it("is the middle for a flat range", () => {
        expect(normalise(5, { min: 5, max: 5 })).toBe(0.5);
    });
});

describe("available metrics", () => {
    it("offers pace from the clock, nothing else for a bare route", () => {
        expect([...availableMetrics(streams())]).toEqual(["pace"]);
    });
    it("disables what the activity lacks", () => {
        const a = availableMetrics(streams({ hr: Array(40).fill(null) }));
        for (const k of ["hr", "power", "elevation", "grade"] as const) expect(a.has(k)).toBe(false);
    });
    it("enables hr, power, elevation and grade when streams exist", () => {
        const v = Array.from({ length: 40 }, (_, i) => 100 + i);
        const a = availableMetrics(streams({ hr: v, powerW: v, eleM: v }));
        expect([...a].sort()).toEqual(["elevation", "grade", "hr", "pace", "power"]);
    });
    it("has no pace without a clock or recorded speed", () => {
        expect(availableMetrics(streams({ timeS: null })).has("pace")).toBe(false);
    });
    it("picks pace first, else the first with data, else none", () => {
        expect(defaultMetric(new Set(["hr", "pace"]))).toBe("pace");
        expect(defaultMetric(new Set(["power", "hr"]))).toBe("hr");
        expect(defaultMetric(new Set())).toBeNull();
    });
});

describe("gradeSeries", () => {
    it("is about 5 % on a steady climb and negative downhill", () => {
        const up = gradeSeries(streams({ eleM: Array.from({ length: 40 }, (_, i) => i * 5) }))!;
        expect(up[20]).toBeCloseTo(5, 1);
        const down = gradeSeries(streams({ eleM: Array.from({ length: 40 }, (_, i) => 200 - i * 5) }))!;
        expect(down[20]).toBeCloseTo(-5, 1);
    });
    it("is null without elevation", () => {
        expect(gradeSeries(streams())).toBeNull();
    });
});

describe("valueRange", () => {
    it("ignores spikes except for elevation", () => {
        const vals = [...Array.from({ length: 98 }, (_, i) => 100 + i), 400, 0];
        expect(valueRange(vals, "hr").max).toBeLessThan(400);
        expect(valueRange(vals, "elevation")).toEqual({ min: 0, max: 400 });
    });
    it("centres grade on zero", () => {
        const r = valueRange([-2, 0, 6], "grade");
        expect(r.min).toBe(-r.max);
    });
    it("never returns an empty range", () => {
        const r = valueRange([150, 150, 150], "hr");
        expect(r.max).toBeGreaterThan(r.min);
    });
});

describe("buildSegments", () => {
    const scale = sequentialScale({ min: 0, max: 10 }, false);

    it("merges equal colours into runs sharing their boundary sample", () => {
        // 0-0, 0-0, then the 0-10 step in its own mid colour, then 10-10
        const segs = buildSegments([0, 0, 0, 10, 10], scale, "#999999");
        expect(segs).toHaveLength(3);
        expect(segs[0]).toMatchObject({ from: 0, to: 2 });
        expect(segs[1]).toMatchObject({ from: 2, to: 3 });
        expect(segs[2]).toMatchObject({ from: 3, to: 4 });
    });
    it("covers every step with no gap", () => {
        const values = Array.from({ length: 200 }, (_, i) => i % 11);
        const segs = buildSegments(values, scale, "#999999");
        expect(segs[0].from).toBe(0);
        expect(segs[segs.length - 1].to).toBe(199);
        for (let i = 1; i < segs.length; i++) expect(segs[i].from).toBe(segs[i - 1].to);
    });
    it("draws steps without data in the neutral colour", () => {
        const segs = buildSegments([5, null, null, 5], scale, "#999999");
        expect(segs.map(s => s.colour)).toContain("#999999");
    });
    it("needs two samples", () => {
        expect(buildSegments([1], scale, "#999999")).toEqual([]);
    });
    it("honours a swapped-in scale (e.g. heart rate zones)", () => {
        const zones = { colourAt: (v: number) => (v > 150 ? "#ff0000" : "#00ff00"), legend: { kind: "bands" as const, bands: [] } };
        const segs = buildSegments([100, 100, 180, 180], zones, "#999999");
        expect(segs.map(s => s.colour)).toEqual(["#00ff00", "#ff0000"]);
    });
});

describe("scales and labels", () => {
    it("has a scale for every metric", () => {
        expect(Object.keys(COLOUR_SCALES).sort()).toEqual(["elevation", "grade", "hr", "pace", "power"]);
    });
    it("uses a different ramp in dark mode", () => {
        const r = { min: 0, max: 1 };
        expect(sequentialScale(r, false).colourAt(0)).not.toBe(sequentialScale(r, true).colourAt(0));
    });
    it("labels pace per km, speed for rides", () => {
        expect(describeValue(metricInfo("pace", "run"), 1000 / 5.5 / 60)).toBe("5:30 /km");
        expect(describeValue(metricInfo("pace", "ride"), 10)).toBe("36.0 km/h");
        expect(metricInfo("pace", "run").also?.(1000 / 5.5 / 60)).toBe("10.9 km/h");
        expect(metricInfo("pace", "ride").also).toBeUndefined();
        expect(describeValue(metricInfo("hr", "run"), 141.6)).toBe("142 bpm");
        expect(describeValue(metricInfo("grade", "run"), 3.24)).toBe("3.2 %");
        expect(describeValue(metricInfo("hr", "run"), null)).toBe("no data");
    });
    it("metricValues returns recorded power", () => {
        const v = Array.from({ length: 40 }, () => 200);
        expect(metricValues(streams({ powerW: v }), "power")).toEqual(v);
    });

    describe("heart rate scale", () => {
        const zones = { method: "MaxHr" as const, maxHr: 190, restingHr: null, lthr: null, upperBounds: [114, 133, 152, 171] };
        it("keeps the sequential ramp without zones", () => {
            const r = { min: 100, max: 180 };
            expect(heartRateScale(r, false).legend.kind).toBe("ramp");
            expect(heartRateScale(r, false, null).colourAt(150)).toBe(sequentialScale(r, false).colourAt(150));
        });
        it("colours by zone with a band legend when zones are set", () => {
            const s = heartRateScale({ min: 100, max: 180 }, false, zones);
            expect(s.colourAt(100)).toBe(zoneColour(0, false));
            expect(s.colourAt(152)).toBe(zoneColour(2, false));
            expect(s.colourAt(180)).toBe(zoneColour(4, false));
            expect(s.colourAt(180)).not.toBe(heartRateScale({ min: 100, max: 180 }, true, zones).colourAt(180));
            if (s.legend.kind !== "bands") throw new Error("bands expected");
            expect(s.legend.bands).toHaveLength(5);
            expect(s.legend.bands[4].label).toBe("Maximum ≥ 172");
        });
    });
});
