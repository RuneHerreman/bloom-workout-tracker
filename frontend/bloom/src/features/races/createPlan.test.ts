import { describe, expect, it } from "vitest";
import { setsFor } from "./createPlan.ts";
import { INTERVALS_KM } from "./racePlan.ts";

describe("setsFor", () => {
    it.each(["Run", "Ride", "Swim"] as const)("gives every %s set a distance and a time, as the API asks", sport => {
        for (const kind of ["easy", "long", "intervals"] as const)
            for (const s of setsFor({ weekday: "Monday", sport, kind }, 8, 360)) expect([s.distance! > 0, /^\d\d:\d\d:\d\d$/.test(s.duration!)]).toEqual([true, true]);
    });

    it.each(["Run", "Ride", "Swim"] as const)("has %s intervals of the distance the plan counts on", sport =>
        expect(setsFor({ weekday: "Monday", sport, kind: "intervals" }, 0, 360).reduce((km, s) => km + s.distance!, 0)).toBeCloseTo(INTERVALS_KM[sport]));

    it("takes the usual pace for an easy run", () =>
        expect(setsFor({ weekday: "Monday", sport: "Run", kind: "easy" }, 10, 360)).toMatchObject([{ distance: 10, duration: "01:00:00", target: { value: 2 } }]));
});
