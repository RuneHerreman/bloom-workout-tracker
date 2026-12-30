import { describe, expect, it } from "vitest";
import { buildingNote, coverageNote, estimateNote, everydayNote, explain, rampNote, signed } from "./loadText.ts";
import loadText from "./loadText.ts?raw";
import loadPage from "./pages/load.tsx?raw";
import methodsPage from "../methods/MethodsPage.tsx?raw";

const coverage = { sessions: 20, notRated: 3, noLength: 1, estimatedLength: 8, estimatedEffort: 0 };

describe("coverageNote", () => {
    it("says how many sessions are missing, and why", () => {
        expect(coverageNote(coverage)).toMatch(/^4 of 20 sessions have no load \(3 not rated, 1 without a time\), so the chart covers 80%\./);
        expect(coverageNote({ ...coverage, notRated: 1, noLength: 0, sessions: 1 })).toMatch(/^1 of 1 session has no load \(1 not rated\)/);
    });

    it("says nothing when every session has a load", () => {
        expect(coverageNote({ ...coverage, notRated: 0, noLength: 0 })).toBeNull();
    });
});

it("names the estimated lengths", () => {
    expect(estimateNote(coverage, 3)).toContain("8 strength sessions without a recorded length: estimated at 3 minutes a set");
    expect(estimateNote({ ...coverage, estimatedLength: 0 }, 3)).toBeNull();
});

it("names the everyday activity whose effort is estimated", () => {
    expect(everydayNote({ ...coverage, estimatedEffort: 3 })).toContain("3 everyday activities without a rating");
    expect(everydayNote(coverage)).toBeNull();
});

it("describes the ramp as a direction", () => {
    expect([12.4, 0.3, -5].map(rampNote)).toEqual(["building up", "holding steady", "easing off"]);
    expect([12.4, 0.3, -5].map(signed)).toEqual(["+12", "0", "−5"]);
});

it("explains the lines with the configured time constants", () => {
    const e = explain({ fitnessDays: 50, fatigueDays: 10 });
    expect(e.fitness).toContain("50 days");
    expect(e.fatigue).toContain("10 days");
    expect(buildingNote(12)).toContain("12 of 28 days");
});

// #87: the ramp is information about how fast load changes, never a risk score. Comments may explain why.
it("never calls the ramp an injury risk", () => {
    for (const source of [loadText, loadPage, methodsPage]) {
        // The comparison with studies (#326) is about their figures, not the ramp.
        const text = source.replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, "")
            .replace(/<section id="peer-norms">[\s\S]*?<\/section>/, "").replace(/.*Muscle-strengthening activities are associated.*/, "");
        expect(text.match(/.*(injur|risk|danger).*/gi)?.filter(line => !line.includes("doesn't tell you")) ?? []).toEqual([]);
    }
});
