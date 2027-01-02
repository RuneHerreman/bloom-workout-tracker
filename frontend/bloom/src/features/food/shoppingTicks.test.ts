import { beforeEach, describe, expect, it, vi } from "vitest";
import { shoppingAmount } from "./foodMath.ts";
import { isTicked, readTicks, toggleTick } from "./shoppingTicks.ts";

const rice = { key: "rice", name: "Rice", brand: null, icon: null, grams: 250, servingName: null, servingCount: null, until: "2026-12-09" };

beforeEach(() => {
    const store = new Map<string, string>();
    vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) });
});

describe("shopping list ticks", () => {
    it("are remembered, and go again", () => {
        const ticks = toggleTick({}, rice);
        expect(isTicked(readTicks("2026-12-07"), rice)).toBe(true);
        expect(isTicked(toggleTick(ticks, rice), rice)).toBe(false);
    });
    it("open again when more is planned, not when some is eaten", () => {
        const ticks = toggleTick({}, rice);
        expect(isTicked(ticks, { ...rice, grams: 400 })).toBe(false);
        expect(isTicked(ticks, { ...rice, grams: 100 })).toBe(true);
    });
    it("are over once the days they were for have passed", () => {
        toggleTick({}, rice);
        expect(isTicked(readTicks("2026-12-10"), { ...rice, until: "2026-12-16" })).toBe(false);
    });
});

describe("shoppingAmount", () => {
    it("shows portions, grams and kilos", () => {
        expect(shoppingAmount({ grams: 353.2, servingName: "1 medium", servingCount: 3 })).toBe("3 × medium (354 g)");
        expect(shoppingAmount({ grams: 1500, servingName: null, servingCount: null })).toBe("1.5 kg");
        expect(shoppingAmount({ grams: null, servingName: null, servingCount: null })).toBe("");
    });
});
