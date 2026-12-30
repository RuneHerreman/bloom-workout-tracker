import { describe, expect, it } from "vitest";
import { exerciseAddress } from "./oldLinks.ts";

const to = (metric: string, id?: string, search = "") => exerciseAddress(metric, id, new URLSearchParams(search));

describe("old links to PRs, Volume and Cardio", () => {
    it("open PRs on the heaviest sets of the last year, of the same lift", () => {
        expect(to("lifts")).toBe("/insights/exercises?show=heaviest&range=1Y");
        expect(to("lifts", "abc")).toBe("/insights/exercises/abc?show=heaviest&range=1Y");
        expect(to("records")).toBe("/insights/exercises?show=heaviest&range=1Y");
    });

    it("open Volume on all strength", () => {
        expect(to("volume")).toBe("/insights/exercises/strength?show=volume");
    });

    it("open Cardio on all cardio, or on the same activity", () => {
        expect(to("cardio")).toBe("/insights/exercises/cardio");
        expect(to("cardio", "abc", "show=pace")).toBe("/insights/exercises/abc?show=pace");
    });

    it("keep the view, range and day they asked for", () => {
        expect(to("lifts", "abc", "show=e1rm&range=1D&day=2026-01-02")).toBe("/insights/exercises/abc?show=e1rm&range=1D&day=2026-01-02");
    });

    it("leave every other page alone", () => {
        expect(to("weight")).toBeNull();
        expect(to("exercises", "abc")).toBeNull();
    });
});
