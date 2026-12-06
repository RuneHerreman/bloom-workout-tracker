import { describe, it, expect } from "vitest";
import type { ExerciseGroup } from "../assets/js/data/apiShared.ts";
import { canLinkWithNext, groupLabel, linkWithNext, nextInRound, normalizeGroups, parseGroup, unlinkExercise } from "./exerciseGroups.ts";

interface Item { id: string; group?: ExerciseGroup | null }
const g = (letter: string, position: number): ExerciseGroup => ({ letter, position });
const plain = (...ids: string[]): Item[] => ids.map(id => ({ id }));
const labels = (list: Item[]) => list.map(i => groupLabel(i) ?? "-");

describe("linkWithNext", () => {
    it("links two normal exercises as A1 / A2 (acceptance: link shows as superset A1/A2)", () => {
        expect(labels(linkWithNext(plain("a", "b", "c"), 0))).toEqual(["A1", "A2", "-"]);
        expect(labels(linkWithNext(plain("a", "b", "c"), 1))).toEqual(["-", "A1", "A2"]);
    });

    it("grows a group into a circuit when the next exercise is linked too", () => {
        const pair = linkWithNext(plain("a", "b", "c"), 0);
        expect(labels(linkWithNext(pair, 1))).toEqual(["A1", "A2", "A3"]);
    });

    it("joins an exercise above a group as its new first member", () => {
        const pair = linkWithNext(plain("a", "b", "c"), 1);
        expect(labels(linkWithNext(pair, 0))).toEqual(["A1", "A2", "A3"]);
    });

    it("merges two neighbouring groups and relabels the later ones", () => {
        const two = linkWithNext(linkWithNext(plain("a", "b", "c", "d", "e"), 0), 3);
        expect(labels(two)).toEqual(["A1", "A2", "-", "B1", "B2"]);
        const joinedBelow = linkWithNext(two, 2);
        expect(labels(joinedBelow)).toEqual(["A1", "A2", "B1", "B2", "B3"]);
        expect(labels(linkWithNext(joinedBelow, 1))).toEqual(["A1", "A2", "A3", "A4", "A5"]);
    });

    it("does nothing for the last exercise or when they are already linked", () => {
        const list = linkWithNext(plain("a", "b"), 0);
        expect(canLinkWithNext(list, 0)).toBe(false);
        expect(canLinkWithNext(list, 1)).toBe(false);
        expect(linkWithNext(list, 1)).toBe(list);
    });
});

describe("unlinkExercise", () => {
    it("turns both exercises of a pair back into normal ones (acceptance: unlink)", () => {
        const pair = linkWithNext(plain("a", "b"), 0);
        expect(labels(unlinkExercise(pair, 0))).toEqual(["-", "-"]);
        expect(labels(unlinkExercise(pair, 1))).toEqual(["-", "-"]);
    });

    it("keeps the rest of a circuit together", () => {
        const circuit = normalizeGroups([{ id: "a", group: g("A", 1) }, { id: "b", group: g("A", 2) }, { id: "c", group: g("A", 3) }]);
        expect(labels(unlinkExercise(circuit, 2))).toEqual(["A1", "A2", "-"]);
        expect(labels(unlinkExercise(circuit, 0))).toEqual(["-", "A1", "A2"]);
        expect(labels(unlinkExercise(circuit, 1))).toEqual(["-", "-", "-"]);
    });
});

describe("normalizeGroups", () => {
    it("drops groups of one and renumbers the rest", () => {
        const list: Item[] = [{ id: "a", group: g("A", 1) }, { id: "b" }, { id: "c", group: g("B", 1) }, { id: "d", group: g("B", 2) }];
        expect(labels(normalizeGroups(list))).toEqual(["-", "-", "A1", "A2"]);
    });

    it("splits a group that was pulled apart by a reorder", () => {
        const list: Item[] = [{ id: "a", group: g("A", 1) }, { id: "x" }, { id: "b", group: g("A", 2) }, { id: "c", group: g("A", 3) }];
        expect(labels(normalizeGroups(list))).toEqual(["-", "-", "A1", "A2"]);
    });

    it("leaves a valid list as it is", () => {
        const list: Item[] = [{ id: "a", group: g("A", 1) }, { id: "b", group: g("A", 2) }, { id: "c" }];
        expect(normalizeGroups(list)).toEqual(list);
    });
});

describe("parseGroup", () => {
    it("reads labels and API objects, and nothing else", () => {
        expect(parseGroup("a2")).toEqual(g("A", 2));
        expect(parseGroup(" B10 ")).toEqual(g("B", 10));
        expect(parseGroup({ letter: "C", position: 1 })).toEqual(g("C", 1));
        for (const bad of ["", "A", "A0", "12", "AB1", null, undefined, 3, {}]) expect(parseGroup(bad)).toBeNull();
    });
});

describe("nextInRound", () => {
    it("walks A1 set 1 → A2 set 1 → A1 set 2 → A2 set 2 (acceptance: focus moves to A2 set 1)", () => {
        expect(nextInRound([2, 2], 0, 0)).toEqual({ member: 1, setIndex: 0 });
        expect(nextInRound([2, 2], 1, 0)).toEqual({ member: 0, setIndex: 1 });
        expect(nextInRound([2, 2], 0, 1)).toEqual({ member: 1, setIndex: 1 });
        expect(nextInRound([2, 2], 1, 1)).toBeNull();
    });

    it("goes through a circuit of three in order", () => {
        expect(nextInRound([2, 2, 2], 0, 0)).toEqual({ member: 1, setIndex: 0 });
        expect(nextInRound([2, 2, 2], 1, 0)).toEqual({ member: 2, setIndex: 0 });
        expect(nextInRound([2, 2, 2], 2, 0)).toEqual({ member: 0, setIndex: 1 });
    });

    it("skips an exercise that has no such set", () => {
        expect(nextInRound([3, 1], 0, 0)).toEqual({ member: 1, setIndex: 0 });
        expect(nextInRound([3, 1], 1, 0)).toEqual({ member: 0, setIndex: 1 });
        expect(nextInRound([3, 1], 0, 1)).toEqual({ member: 0, setIndex: 2 });
        expect(nextInRound([3, 1], 0, 2)).toBeNull();
    });
});
