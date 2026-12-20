import { describe, expect, it } from "vitest";
import type { LoggedWorkout } from "../logbook/api.ts";
import { CARD_FOOTER, CARD_TITLE, stepsLine, strengthLine, strengthMinutesAWeek, vo2Line } from "./comparison.ts";

const today = new Date(2026, 11, 20);
const born = (age: number) => `${2026 - age}-01-01`;
const vo2 = (v: number | null, sex: "Male" | "Female" | null, birth: string | null) => vo2Line(v, sex, birth, today).text;

describe("how you compare", () => {
    // Cooper Institute table as printed in the Garmin manual cited on /methods.
    it("gives the percentile from the table", () => {
        expect(vo2(45.4, "Male", born(25))).toBe("Around percentile 60 for men 20–29.");
        expect(vo2(42.4, "Female", born(35))).toBe("Around percentile 80 for women 30–39.");
        expect(vo2(35.6, "Male", born(55))).toBe("Around percentile 40 for men 50–59.");
        expect(vo2(20, "Female", born(65))).toContain("Below the 40th percentile");
        expect(vo2(60, "Male", born(45))).toContain("At or above the 95th percentile");
    });
    it("says what is missing", () => {
        expect(vo2(45, null, born(30))).toContain("Add your sex to");
        expect(vo2(45, "Male", null)).toContain("Add your birth date");
        expect(vo2(45, null, null)).toContain("sex and birth date");
        expect(vo2(null, "Male", born(30))).toContain("No VO2 max yet");
        expect(vo2(45, "Male", born(85))).toContain("20 to 79");
    });
    it("averages the days with steps against the level for the age band", () => {
        const young = stepsLine([7000, null, 9000], born(40), today);
        expect(young.value).toBe("8,000 a day");
        expect(young.text).toContain("8,000 to 10,000");
        expect(stepsLine([5000], born(60), today).text).toContain("6,000 to 8,000");
        expect(stepsLine([5000], null, today).text).toContain("birth date");
    });
    it("counts 3 minutes a strength set over 4 weeks", () => {
        const set = (type: string) => ({ type });
        const log = (loggedAt: string, sets: { type: string }[]) => ({ loggedAt, exercises: [{ sets }] }) as unknown as LoggedWorkout;
        const logs = [
            log("2026-12-19T10:00:00", [...Array(39).fill(set("Strength")), set("Cardio")]),
            log("2026-11-23T10:00:00", [set("Strength")]),
            log("2026-11-22T10:00:00", [set("Strength")]),
        ];
        expect(strengthMinutesAWeek(logs, today)).toBe(30);
        expect(strengthLine(30).note).toContain("estimate");
    });
    it("uses no causal words and predicts nothing about you", () => {
        const lines = [
            ...[[45, "Male", born(30)], [20, "Female", born(30)], [70, "Male", born(30)], [45, null, null], [45, null, born(30)], [45, "Male", null], [null, null, null], [45, "Male", born(90)]]
                .map(([v, s, b]) => vo2Line(v as number | null, s as "Male" | null, b as string | null, today)),
            ...[born(12), born(30), born(70), null].map(b => stepsLine([8000], b, today)),
            stepsLine([], null, today),
            strengthLine(45),
        ];
        const copy = [CARD_TITLE(), CARD_FOOTER(), ...lines.flatMap(l => [l.label, l.value, l.text, l.note])].filter(Boolean);
        const banned = /\b(caus\w*|because|leads? to|prevents?|reduces?|protects?|improves?|boosts?|lowers|extends?|will|you['’]ll|your risk|live[sd]? longer|years? (added|of life)|adds? \w+ years|makes? you)\b/i;
        for (const sentence of copy) expect(sentence).not.toMatch(banned);
        expect(CARD_FOOTER()).toContain("averages");
    });
});
