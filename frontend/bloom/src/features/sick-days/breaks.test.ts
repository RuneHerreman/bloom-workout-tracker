import { describe, expect, it } from "vitest";
import type { InjuryData } from "../injuries/api.ts";
import { breaksOf } from "./breaks.ts";

const injury = (id: string, start: string, end: string | null): InjuryData => ({ id, area: "Knee", side: null, start, end, avoid: [], fine: [], notAsSwap: [] });

describe("breaksOf", () => {
    it("puts what's going on apart, sick or injured, the latest first", () => {
        const { now, earlier } = breaksOf([{ id: "s1", start: "2026-12-29", end: null }], [injury("i1", "2026-12-19", null), injury("i2", "2026-12-30", null)]);
        expect(now.map(b => b.id)).toEqual(["i2", "s1", "i1"]);
        expect(earlier).toEqual([]);
    });

    it("lists what's over by when it ended, not when it started", () => {
        const { now, earlier } = breaksOf(
            [{ id: "s1", start: "2026-11-14", end: "2026-11-18" }, { id: "s2", start: "2026-06-24", end: "2026-06-24" }],
            [injury("i1", "2026-07-24", "2026-12-01"), injury("i2", "2026-07-01", "2026-08-22")]);
        expect(now).toEqual([]);
        expect(earlier.map(b => b.id)).toEqual(["i1", "s1", "i2", "s2"]);
    });
});
