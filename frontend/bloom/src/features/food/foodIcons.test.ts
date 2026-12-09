import { describe, expect, it } from "vitest";
import { iconFor } from "./foodIcons.ts";

describe("iconFor", () => {
    it("uses the chosen icon first", () => expect(iconFor("Kipfilet", "🍕")).toBe("🍕"));
    it("guesses from Dutch and English words, compounds included", () => {
        expect(iconFor("Kipfilet Pittig")).toBe("🍗");
        expect(iconFor("Gouda Jeune 48+")).toBe("🧀");
        expect(iconFor("Broodje Kip BBQ")).toBe("🥪");
        expect(iconFor("Vakens-en Rundgehakt")).toBe("🥩");
    });
    it("matches at the start of a word only", () => expect(iconFor("Basmati rijst")).toBe("🍚"));
    it("has no guess for an unknown name", () => expect(iconFor("Qubo Tijger")).toBeNull());
});
