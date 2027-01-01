import { describe, expect, it } from "vitest";
import { fuelPack, type FuelItem, type Weather } from "./fuelPack.ts";

const gel: FuelItem = { id: "gel", name: "Gel", grams: 25 }, banana: FuelItem = { id: "banana", name: "Banana", grams: 27 };
const pack = (over: Partial<Parameters<typeof fuelPack>[0]> = {}) => fuelPack({ minutes: 90, limit: 60, weather: "mild", bottleMl: 500, mix: false, items: [gel], ...over });

describe("fuelPack", () => {
    it("needs only water under an hour", () => expect(pack({ minutes: 59 })).toBeNull());

    it("packs gels with water for a run of an hour and a half", () => {
        const p = pack()!;
        expect(p).toMatchObject({ gramsPerHour: 60, carbsG: 100, drinkMl: 750, water: 2, mixed: null, saltG: 0.9 });
        expect(p.food).toEqual([{ item: gel, count: 4, at: [20, 40, 60, 80] }]);
        expect(p.sips.at).toEqual([20, 40, 60, 80]);
    });

    it("puts half the bottles in as sports drink next to food", () => {
        const p = pack({ minutes: 130, mix: true })!;
        expect(p).toMatchObject({ carbsG: 125, mixed: { bottles: 1, gramsEach: 50 }, water: 1, drinkMl: 1000 });
        expect(p.food).toEqual([{ item: gel, count: 3, at: [20, 70, 120] }]);
    });

    it("drinks more in the heat", () => {
        const ml = (["cool", "mild", "hot"] as Weather[]).map(weather => pack({ minutes: 120, weather })!.drinkMl);
        expect(ml).toEqual([800, 1000, 1400]);
    });

    it("takes turns between what you picked", () => {
        const p = pack({ minutes: 120, items: [gel, banana] })!;
        expect(p.food.map(f => f.count)).toEqual([3, 2]);
    });

    it("has nothing to eat when you picked nothing", () => expect(pack({ items: [] })!).toMatchObject({ carbsG: 0, food: [] }));

    it("stays within what your stomach takes, for any session", () => {
        for (let minutes = 60; minutes <= 360; minutes += 5) for (const limit of [30, 60, 90]) for (const bottleMl of [500, 750])
            for (const mix of [false, true]) for (const items of [[], [gel], [gel, banana]]) {
                if (!mix && !items.length) continue;
                const p = pack({ minutes, limit, bottleMl, mix, items })!, what = JSON.stringify({ minutes, limit, bottleMl, mix, items: items.length });
                const target = (p.gramsPerHour * minutes) / 60;
                expect(p.gramsPerHour, what).toBeLessThanOrEqual(limit);
                // Whole gels and 5 g of sugar at a time can't hit it exactly.
                const off = items.length ? 14 : 5 * p.mixed!.bottles;
                expect(Math.abs(p.carbsG - target), what).toBeLessThanOrEqual(Math.max(off, items.length && !mix ? 25 : 0) + 1);
                if (p.mixed) expect(p.mixed.gramsEach, what).toBeLessThanOrEqual((bottleMl * limit) / 600 + 5);
                expect((p.water + (p.mixed?.bottles ?? 0)) * bottleMl, what).toBeGreaterThanOrEqual(p.drinkMl);
                for (const at of [...p.food.flatMap(f => f.at), ...p.sips.at]) { expect(at, what).toBeGreaterThanOrEqual(20); expect(at, what).toBeLessThanOrEqual(minutes - 10); }
            }
    });
});
