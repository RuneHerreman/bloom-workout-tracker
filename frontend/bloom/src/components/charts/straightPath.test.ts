import { describe, expect, it } from "vitest";
import { straightPath } from "./straightPath.ts";

describe("straightPath", () => {
    it("goes straight from point to point", () => {
        expect(straightPath([[0, 0], [10, 20.04], [20, 5]])).toBe("M0.0,0.0L10.0,20.0L20.0,5.0");
    });

    it("draws nothing without points, and only moves for one", () => {
        expect(straightPath([])).toBe("");
        expect(straightPath([[1, 2]])).toBe("M1.0,2.0");
    });
});
