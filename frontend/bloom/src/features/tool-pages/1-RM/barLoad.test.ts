import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BARS, loadable, platesPerSide, SMALL_PLATES, usualBar, warmUps, type Equipment } from "./barLoad.ts";
import { equipmentFor, readEquipment, rememberEquipment } from "./equipment.ts";

const bar = (over: Partial<Equipment> = {}): Equipment => ({ barKg: 20, smallestKg: 1.25, step: 2.5, ...over });
const noBar = bar({ barKg: null });

describe("usualBar", () => {
    it("knows the bar from the lift, and none for dumbbells, cables and machines", () => {
        expect(["Bench Press", "Trap Bar Deadlift", "EZ Bar Curl", "Landmine Barbell Row"].map(usualBar)).toEqual([20, 25, 10, 20]);
        expect(["Incline Dumbbell Press", "Lat Pulldown", "Leg Press"].map(usualBar)).toEqual([null, null, null]);
    });
});

describe("loadable", () => {
    it("rounds down to what the plates make, both sides at once", () => {
        expect(loadable(76.9, bar())).toBe(75);
        expect(loadable(77.5, bar())).toBe(77.5);
        expect(loadable(76.9, bar({ smallestKg: 2.5 }))).toBe(75);
        expect(loadable(76.9, bar({ smallestKg: 0.5 }))).toBe(76);
    });

    it("rounds to the step without a bar", () => {
        expect(loadable(33.9, noBar)).toBe(32.5);
        expect(loadable(33.9, bar({ barKg: null, step: 5 }))).toBe(30);
    });
});

describe("platesPerSide", () => {
    it("loads the heaviest first", () => {
        expect(platesPerSide(75, bar())).toEqual([25, 2.5]);
        expect(platesPerSide(62.5, bar())).toEqual([20, 1.25]);
        expect(platesPerSide(20, bar())).toEqual([]);
    });

    it("has nothing to load without a bar or under its weight", () => {
        expect(platesPerSide(50, noBar)).toBeNull();
        expect(platesPerSide(15, bar())).toBeNull();
    });

    it("always adds up to the weight that was worked out", () => {
        for (const barKg of BARS) for (const smallestKg of SMALL_PLATES) for (let kg = barKg; kg <= 260; kg += 0.7) {
            const equipment = bar({ barKg, smallestKg }), load = loadable(kg, equipment);
            expect(load).toBeLessThanOrEqual(kg + 1e-9);
            expect(barKg + 2 * platesPerSide(load, equipment)!.reduce((a, b) => a + b, 0), `${kg} kg, bar ${barKg}, plate ${smallestKg}`).toBeCloseTo(load, 6);
        }
    });
});

describe("warmUps", () => {
    it("starts with the empty bar and gets heavier with fewer reps", () => {
        expect(warmUps(75, bar())).toEqual([{ kg: 20, reps: 10 }, { kg: 37.5, reps: 5 }, { kg: 52.5, reps: 3 }, { kg: 62.5, reps: 1 }]);
    });

    it("never repeats a weight or reaches the working one", () => {
        for (const equipment of [bar(), noBar]) for (let kg = 2.5; kg <= 200; kg += 2.5) {
            const all = [...warmUps(kg, equipment).map(w => w.kg), kg];
            expect(all).toEqual([...new Set(all)].sort((a, b) => a - b));
        }
    });

    it("never goes under the empty bar", () => {
        expect(warmUps(20, bar())).toEqual([]);
        expect(warmUps(30, bar())).toEqual([{ kg: 20, reps: 10 }, { kg: 25, reps: 1 }]);
    });
});

describe("the bar and plates you have", () => {
    const store = new Map<string, string>();
    beforeEach(() => { store.clear(); vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) }); });
    afterEach(() => vi.unstubAllGlobals());

    it("remembers them, and your bar for a lift wins over the usual one", () => {
        rememberEquipment({ smallestKg: 0.5, step: 5, bars: { bench: 15, row: null } });
        const saved = readEquipment();
        expect(equipmentFor(saved, "bench", "Bench Press")).toEqual({ barKg: 15, smallestKg: 0.5, step: 5 });
        expect(equipmentFor(saved, "row", "Barbell Row").barKg).toBeNull();
        expect(equipmentFor(saved, "squat", "Squat").barKg).toBe(20);
    });

    it("falls back when what's stored makes no sense", () => {
        store.set("bloom.1rm.equipment", JSON.stringify({ smallestKg: 99, step: "x", bars: { bench: 17 } }));
        expect(readEquipment()).toEqual({ smallestKg: 1.25, step: 2.5, bars: {} });
        store.set("bloom.1rm.equipment", "{");
        expect(readEquipment()).toEqual({ smallestKg: 1.25, step: 2.5, bars: {} });
    });
});
