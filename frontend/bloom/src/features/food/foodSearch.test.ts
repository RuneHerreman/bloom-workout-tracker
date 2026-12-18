import { describe, expect, it } from "vitest";
import { matchTier, rankFoods, TYPO } from "./foodSearch.ts";
import type { FoodData, RecentFoodData } from "./types.ts";

const food = (id: string, name: string, brand: string | null = null) => ({ id, name, brand }) as FoodData;
const logged = (f: FoodData) => ({ food: f }) as RecentFoodData;

describe("food search ranking", () => {
    it("tells whole words, prefixes, insides and typos apart, in any order and without accents", () => {
        expect(matchTier(food("1", "Chicken breast"), "breast chicken")).toBe(0);
        expect(matchTier(food("1", "Chicken breast"), "chick")).toBe(1);
        expect(matchTier(food("1", "Skipjack"), "kip")).toBe(2);
        expect(matchTier(food("1", "Skyr"), "skur")).toBe(TYPO);
        expect(matchTier(food("1", "Crème brûlée", "Côte"), "creme cote")).toBe(0);
    });

    it("puts the exact match before a prefix and a typo match, however often those are logged", () => {
        const exact = food("e", "Rice"), prefix = food("p", "Ricecake"), typo = food("t", "Ride bar");
        expect(rankFoods([typo, prefix, exact], "rice", [logged(typo), logged(prefix)])).toEqual([exact, prefix, typo]);
    });

    it("puts a food you log often above an equal match you never logged", () => {
        const never = food("a", "Oat bar"), often = food("b", "Oat milk");
        expect(rankFoods([never, often], "oat", [logged(often)])).toEqual([often, never]);
    });

    it("puts the food that is what you typed above a recent snack that only has the word in its name", () => {
        const plain = food("a", "Mini Paprika"), snack = food("b", "Lay's Oven Baked Grilled Paprika");
        expect(rankFoods([snack, plain], "paprika", [logged(snack)])).toEqual([plain, snack]);
    });
});
