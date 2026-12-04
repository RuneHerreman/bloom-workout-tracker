import { describe, expect, it } from "vitest";
import { describeSessionRpe, isSessionRpeEnabled, SESSION_RPE_ANCHORS, SESSION_RPE_VALUES, shouldPromptSessionRpe } from "./sessionRpe.ts";

describe("shouldPromptSessionRpe", () => {
    it("always asks when set to Always", () => {
        expect(shouldPromptSessionRpe("Always", true)).toBe(true);
        expect(shouldPromptSessionRpe("Always", false)).toBe(true);
    });

    it("asks only for sessions started from a template when set to TemplateSessionsOnly", () => {
        expect(shouldPromptSessionRpe("TemplateSessionsOnly", true)).toBe(true);
        expect(shouldPromptSessionRpe("TemplateSessionsOnly", false)).toBe(false);
    });

    it("never asks when set to Never", () => {
        expect(shouldPromptSessionRpe("Never", true)).toBe(false);
        expect(shouldPromptSessionRpe("Never", false)).toBe(false);
    });
});

describe("isSessionRpeEnabled", () => {
    it("hides the feature only when Never", () => {
        expect(isSessionRpeEnabled("Always")).toBe(true);
        expect(isSessionRpeEnabled("TemplateSessionsOnly")).toBe(true);
        expect(isSessionRpeEnabled("Never")).toBe(false);
    });
});

describe("CR-10 scale", () => {
    it("covers 0 to 10 and labels exactly Foster's anchors", () => {
        expect(SESSION_RPE_VALUES).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
        expect(Object.keys(SESSION_RPE_ANCHORS).map(Number)).toEqual([0, 1, 2, 3, 4, 5, 7, 10]);
        expect(SESSION_RPE_ANCHORS[7]).toBe("Very hard");
    });

    it("describes unlabelled numbers by their neighbours", () => {
        expect(describeSessionRpe(10)).toBe("Maximal");
        expect(describeSessionRpe(6)).toBe("Between hard and very hard");
        expect(describeSessionRpe(9)).toBe("Between very hard and maximal");
    });
});
