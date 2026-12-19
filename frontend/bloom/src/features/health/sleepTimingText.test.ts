import { describe, expect, it } from "vitest";
import type { SleepRegularity, SocialJetlag } from "./api.ts";
import { clockText, jetlagNote, jetlagValue, regularityNote } from "./sleepTimingText.ts";

const regularity = (r: Partial<SleepRegularity> = {}): SleepRegularity => ({ sri: 86, nights: 12, nightsNeeded: 0, gap: null, mean60: 82.4, trend: [], ...r });
const jetlag = (j: Partial<SocialJetlag> = {}): SocialJetlag => ({ minutes: 80, workdayMid: 190, freeDayMid: 270, workdayNights: 18, freeNights: 8, ...j });

describe("sleep timing in words", () => {
    it("writes a clock time", () => {
        expect(clockText(190)).toBe("03:10");
        expect(clockText(0)).toBe("00:00");
    });

    it("sets the score against the person's own mean", () =>
        expect(regularityNote(regularity())).toBe("Over 12 nights of the last 14. Your own mean over 60 days is 82."));

    it("leaves the mean out until there is one", () => expect(regularityNote(regularity({ mean60: null }))).toBe("Over 12 nights of the last 14."));

    it("says how many more nights it takes", () => {
        expect(regularityNote(regularity({ sri: null, nights: 4, nightsNeeded: 1, gap: "NeedsNights" }))).toBe("1 more night of sleep data in the last 14 days gives a score.");
        expect(regularityNote(regularity({ sri: null, nights: 3, nightsNeeded: 2, gap: "NeedsNights" }))).toBe("2 more nights of sleep data in the last 14 days give a score.");
    });

    it("says when a run of missing nights is the problem", () =>
        expect(regularityNote(regularity({ sri: null, nights: 9, gap: "GapInNights" }))).toMatch(/More than 2 nights in a row/));

    it("shows social jetlag in hours and minutes, with the two mid-sleeps", () => {
        expect(jetlagValue(jetlag())).toBe("1 h 20 m");
        expect(jetlagNote(jetlag())).toBe("Mid-sleep 03:10 on workdays, 04:30 on free days (Saturday and Sunday).");
    });

    it("says what is missing for social jetlag", () => {
        const none = jetlag({ minutes: null, workdayMid: null, freeDayMid: null, workdayNights: 2, freeNights: 1 });
        expect(jetlagValue(none)).toBe("–");
        expect(jetlagNote(none)).toBe("Needs 3 workday and 2 weekend nights in the last 4 weeks. You have 2 and 1.");
    });
});
