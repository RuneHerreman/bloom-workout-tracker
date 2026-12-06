import { describe, expect, it } from "vitest";
import { effortDetail, effortRange, effortStart, effortValue, normalizeEffort } from "./bestEfforts.ts";

const dto = (over: Record<string, unknown> = {}) => normalizeEffort({
    key: "5k", label: "5 km", kind: "Distance", distanceM: "5000", durationS: 1458, startDistanceM: 3210.4, startTimeS: 900,
    startIndex: 120, endIndex: "260", avgSpeedMps: 3.43, avgPowerW: null, isPr: true, isRecord: true, ...over,
} as never);

describe("best efforts", () => {
    it("turns the API's numbers (which may arrive as strings) into numbers", () => {
        const e = dto();
        expect(e.distanceM).toBe(5000);
        expect(e.endIndex).toBe(260);
        expect(e.avgPowerW).toBeNull();
    });

    it("selects the stretch by its stream indices", () => {
        expect(effortRange(dto())).toEqual({ start: 120, end: 260 });
    });

    it("shows a distance effort as time and pace", () => {
        const e = dto();
        expect(effortValue(e)).toBe("24:18");
        expect(effortDetail(e)).toBe("4:52 /km");
        expect(effortStart(e)).toBe("3.2 km");
    });

    it("shows a long one with hours", () => {
        expect(effortValue(dto({ key: "half", durationS: 5400 }))).toBe("1:30:00");
    });

    it("shows power in watts and speed in km/h", () => {
        const power = dto({ key: "power-20m", kind: "Power", distanceM: 9600, durationS: 1200, avgPowerW: 262, avgSpeedMps: 8 });
        expect(effortValue(power)).toBe("262 W");
        expect(effortDetail(power)).toBe("28.8 km/h");
        const speed = dto({ key: "speed-5m", kind: "Speed", distanceM: 3000, durationS: 300, avgSpeedMps: 10 });
        expect(effortValue(speed)).toBe("36.0 km/h");
        expect(effortDetail(speed)).toBe("3.0 km");
    });
});
