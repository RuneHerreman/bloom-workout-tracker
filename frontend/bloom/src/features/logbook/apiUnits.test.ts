import { describe, expect, it } from "vitest";
import { withApiUnits } from "./api.ts";
import { defaultSet } from "./logbookUtils.ts";

describe("withApiUnits", () => {
    it("spells the units the way the API accepts them", () => {
        const [strength, cardio] = withApiUnits([
            { ...defaultSet("Strength"), weightUnit: "lbs" },
            { ...defaultSet("Cardio"), distanceUnit: "miles" },
        ]);

        expect(strength.weightUnit).toBe("Lbs");
        expect(cardio.distanceUnit).toBe("Miles");
        expect(withApiUnits([defaultSet("Strength")])[0].weightUnit).toBe("Kg");
        expect(withApiUnits([defaultSet("Cardio")])[0].distanceUnit).toBe("Km");
    });

    it("leaves units that are already right, and missing ones, alone", () => {
        const [set] = withApiUnits([{ ...defaultSet("Strength"), weightUnit: "Kg", distanceUnit: null }]);

        expect(set.weightUnit).toBe("Kg");
        expect(set.distanceUnit).toBeNull();
    });
});
