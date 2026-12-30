import { describe, expect, it } from "vitest";
import type { Exercise } from "../exercises/api.ts";
import type { InjuryData } from "./api.ts";
import { goodSwap, injuriesOf, injuryName, notAsSwap, tickList, ticksToSave } from "./injuries.ts";

const injury = (over: Partial<InjuryData>): InjuryData =>
    ({ id: "i", area: "Shoulder", side: null, start: "2026-12-10", end: null, avoid: [], fine: [], notAsSwap: [], ...over });

describe("injuries", () => {
    const shoulder = injury({ avoid: ["bench"], notAsSwap: ["dips"], fine: ["raise"] });
    const knee = injury({ area: "Knee", start: "2026-12-01", end: "2026-12-20", avoid: ["squat", "bench"] });

    it("count from their first to their last day, and two at once both count", () => {
        expect(injuriesOf([shoulder, knee], "bench", "2026-12-15")).toEqual([shoulder, knee]);
        expect(injuriesOf([shoulder, knee], "bench", "2026-12-09")).toEqual([knee]);
        expect(injuriesOf([shoulder, knee], "bench", "2026-12-20")).toEqual([shoulder, knee]);
        expect(injuriesOf([shoulder, knee], "squat", "2026-12-21")).toEqual([]);
        expect(injuriesOf([shoulder, knee], "raise", "2026-12-15")).toEqual([]);
    });

    it("rule out swaps from either list, and what nobody looked at", () => {
        expect(notAsSwap([shoulder, knee], "2026-12-15")).toEqual(new Set(["bench", "dips", "squat"]));
        expect(notAsSwap([shoulder, knee], "2026-12-25")).toEqual(new Set(["bench", "dips"]));
        expect(notAsSwap([shoulder], "2026-12-01")).toEqual(new Set());
    });

    it("suggest only a swap for the same main muscle, and none when nothing is left", () => {
        const ex = (id: string, main: string[], helpers: string[] = []) =>
            ({ id, name: id, type: "Strength", targetMuscles: [...main, ...helpers], mainMuscles: main }) as Exercise;
        const rdl = ex("Romanian Deadlift", ["Hamstrings", "Glutes"], ["Lower back"]);
        const all = [rdl, ex("Bird Dog", ["Abs"], ["Lower back", "Glutes"]), ex("Hip Thrust", ["Glutes"]), ex("Leg Curl", ["Hamstrings"])];
        expect(goodSwap(rdl, all, new Set(["Leg Curl"]), new Map())?.name).toBe("Hip Thrust");
        expect(goodSwap(rdl, all, new Set(["Leg Curl", "Hip Thrust"]), new Map())).toBeNull();
    });

    it("are named by area and side", () => {
        expect(injuryName(injury({ side: "Left" }))).toBe("Shoulder, left");
        expect(injuryName(injury({ area: "LowerBack" }))).toBe("Lower back");
    });

    it("suggest ticked exercises when new, and never change an existing list by themselves", () => {
        const fresh = tickList(["bench", "dips"], { dips: false, mine: true }, true);
        expect(ticksToSave(fresh, { dips: false, mine: true }, true)).toEqual({ avoid: ["mine", "bench"], fine: ["dips"] });

        const kept = { bench: true, raise: false };
        const known = tickList(["bench", "dips"], kept, false);
        expect(known).toEqual([{ id: "bench", ticked: true }, { id: "raise", ticked: false }, { id: "dips", ticked: false }]);
        expect(ticksToSave(known, kept, false)).toEqual({ avoid: ["bench"], fine: ["raise"] });
    });
});
