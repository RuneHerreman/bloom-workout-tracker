import { describe, expect, it } from "vitest";
import de from "./locales/de.json";
import fr from "./locales/fr.json";
import nl from "./locales/nl.json";
import { SETTINGS, FREQUENCIES } from "../features/settings/registry.ts";
import { SUBJECTS } from "../features/settings/subjects.ts";
import { NAV_GROUPS } from "../components/navigation.ts";
import { SECTIONS } from "../features/profile/profileSections.tsx";

const locales: Record<string, Record<string, string>> = { nl, fr, de };
const sources = import.meta.glob(["../**/*.{ts,tsx}", "!../**/*.test.{ts,tsx}"], { query: "?raw", import: "default", eager: true }) as Record<string, string>;
const placeholders = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort();

/** Every key the app asks for: literal `t("...")` calls, and the texts kept as data and translated where shown. */
const used = [
    ...Object.values(sources).flatMap(code => [...code.matchAll(/(?<![\w.])t\("((?:[^"\\]|\\.)*)"/g)].map(m => JSON.parse(`"${m[1]}"`) as string)),
    // `tn(n, "one", "many")` asks for both forms.
    ...Object.values(sources).flatMap(code => [...code.matchAll(/(?<![\w.])tn\([^"\n]+?, ("(?:[^"\\]|\\.)*"), ("(?:[^"\\]|\\.)*")/g)].flatMap(m => [JSON.parse(m[1]) as string, JSON.parse(m[2]) as string])),
    ...SETTINGS.filter(s => s.available).flatMap(s => [s.label, ...(s.hint ? [s.hint] : [])]),
    ...SUBJECTS.flatMap(s => [s.label, ...(s.hint ? [s.hint] : []), ...s.sections.flatMap(x => x.title ? [x.title] : [])]),
    ...FREQUENCIES.map(f => f.label),
    ...NAV_GROUPS.flatMap(g => [...(g.title ? [g.title] : []), ...g.pages.flatMap(p => [p.label, ...(p.short ? [p.short] : [])])]),
    ...SECTIONS.map(s => s.label),
];

describe("translations", () => {
    it.each(Object.keys(locales))("%s translates every key the app uses", language => {
        expect(used.filter(key => !(key in locales[language]))).toEqual([]);
    });

    it.each(Object.keys(locales))("%s keeps the placeholders", language => {
        for (const [key, text] of Object.entries(locales[language]))
            expect(placeholders(text), key).toEqual(placeholders(key));
    });
});
