import { describe, expect, it } from "vitest";
import { unusualNightsText } from "./unusualNightsText.ts";
import text from "./unusualNightsText.ts?raw";
import section from "../methods/UnusualNightsSection.tsx?raw";
import registry from "../settings/registry.ts?raw";
import nl from "../../i18n/locales/nl.json";
import fr from "../../i18n/locales/fr.json";
import de from "../../i18n/locales/de.json";

it("names the signals", () => {
    expect(unusualNightsText({ signals: ["RestingHr", "RespiratoryRate"] }))
        .toBe("Two unusual nights: resting heart rate and breathing rate higher than usual");
    expect(unusualNightsText({ signals: ["RestingHr", "RespiratoryRate", "SkinTemperature"] }))
        .toBe("Two unusual nights: resting heart rate, breathing rate and skin temperature higher than usual");
});

// #324: claiming to detect an illness can make software a medical device (EU MDR).
describe("never speaks of illness or diagnosis", () => {
    const keys = (source: string) => [...source.matchAll(/\bt\("((?:[^"\\]|\\.)*)"/g)].map(m => JSON.parse(`"${m[1]}"`) as string);
    const entry = registry.slice(registry.indexOf('key: "unusualNights"'));
    const copy = [...keys(text), ...keys(section), ...keys(entry.slice(0, entry.indexOf("},")))];

    it.each([
        ["English", null, /\b(ill|illness|sick|sickness|infect\w*|fever\w*|disease\w*|diagnos\w*|symptom\w*)\b/i],
        ["Dutch", nl, /ziek|infect|koorts|diagnos|aandoening|sympto/i],
        ["French", fr, /malad|infecti|fièvre|diagnos|sympt[oô]m/i],
        ["German", de, /krank|infekt|infizier|fieber|diagnos|symptom/i],
    ])("in %s", (_, locale, banned) => {
        expect(copy.length).toBeGreaterThan(10);
        const words = copy.map(k => locale ? (locale as Record<string, string>)[k] ?? `missing: ${k}` : k);
        expect(words.filter(w => banned.test(w) || w.startsWith("missing: "))).toEqual([]);
    });
});
