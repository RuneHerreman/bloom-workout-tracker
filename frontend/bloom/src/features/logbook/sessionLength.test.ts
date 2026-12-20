import { describe, expect, it } from "vitest";
import { sessionMinutes, sessionTimes, withLength } from "./sessionLength.ts";

const at = (minutes: number) => new Date(Date.UTC(2026, 0, 1, 10, minutes)).toISOString();

describe("session length", () => {
    it("keeps 5 minutes to 4 hours and drops the rest", () => {
        expect(sessionMinutes(sessionTimes(at(0), at(5)))).toBe(5);
        expect(sessionMinutes(sessionTimes(at(0), at(240)))).toBe(240);
        expect(sessionMinutes(sessionTimes(at(0), at(4)))).toBeNull();
        expect(sessionMinutes(sessionTimes(at(0), at(241)))).toBeNull();
    });

    it("starts a typed-in length where the recorded one did, else when it was logged", () => {
        expect(withLength(at(0), at(30), 45)).toEqual({ startedAt: at(0), endedAt: at(45) });
        expect(withLength(null, at(30), 45)).toEqual({ startedAt: at(30), endedAt: at(75) });
    });
});
