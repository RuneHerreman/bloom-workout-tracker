import { describe, expect, it } from "vitest";
import { cardioPace } from "./cardioPace.ts";

describe("cardioPace", () => {
    it("gives min/km for a run", () => expect(cardioPace("00:25:30", 5, "Running")).toBe("5:06 /km"));
    it("gives km/h for a ride", () => expect(cardioPace("02:01:14", 54.82, "Road Cycling")).toBe("27.1 km/h"));
    it("waits for both numbers", () => {
        expect(cardioPace(null, 5, "Running")).toBeNull();
        expect(cardioPace("00:25:00", null, "Running")).toBeNull();
        expect(cardioPace("00:00:00", 5, "Running")).toBeNull();
    });
});
