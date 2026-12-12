import { describe, expect, it } from "vitest";
import { cleanTranscript, speechErrorMessage, speechRecognitionCtor, type SpeechRecognitionCtor } from "./speech.ts";

const Fake = class {} as unknown as SpeechRecognitionCtor;

describe("speechRecognitionCtor", () => {
    it("is null where the API is missing", () => {
        expect(speechRecognitionCtor({})).toBeNull();
        expect(speechRecognitionCtor(undefined)).toBeNull();
    });

    it("finds the standard or the prefixed constructor", () => {
        expect(speechRecognitionCtor({ SpeechRecognition: Fake })).toBe(Fake);
        expect(speechRecognitionCtor({ webkitSpeechRecognition: Fake })).toBe(Fake);
    });

    it("is null in an iOS home-screen app, where the API is there but silent", () => {
        expect(speechRecognitionCtor({ webkitSpeechRecognition: Fake, navigator: { standalone: true } })).toBeNull();
        expect(speechRecognitionCtor({ webkitSpeechRecognition: Fake, navigator: { standalone: false } })).toBe(Fake);
    });
});

describe("cleanTranscript", () => {
    it.each([
        ["Bench press 3 sets of 8 at 80 kilos.", "Bench press 3 sets of 8 at 80 kilos"],
        ["  bench   3x8 80 ", "bench 3x8 80"],
        ["bench 82.5 kilos for 8!", "bench 82.5 kilos for 8"],
        ["bench 80 for 8. curls 3 by 12 at 14.", "bench 80 for 8 curls 3 by 12 at 14"],
    ])("%s", (input, out) => expect(cleanTranscript(input)).toBe(out));
});

describe("speechErrorMessage", () => {
    it("says what to do for the errors a person can fix", () => {
        expect(speechErrorMessage("not-allowed")).toMatch(/blocked/);
        expect(speechErrorMessage("no-speech")).toMatch(/try again/i);
        expect(speechErrorMessage("anything-else")).toMatch(/type it/);
    });
});
