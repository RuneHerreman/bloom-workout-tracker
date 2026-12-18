/**
 * Translations. The English text is the key, so a string without a translation shows in English. A language is one
 * file in `locales/`; `i18n.test.ts` keeps the files complete and in step with each other.
 * The choice belongs to the device (like dark mode), and changing it reloads the app.
 */
export const LANGUAGES = [
    { value: "en", label: "English", locale: "en-GB" },
    { value: "nl", label: "Nederlands", locale: "nl-BE" },
    { value: "fr", label: "Français", locale: "fr-BE" },
    { value: "de", label: "Deutsch", locale: "de-DE" },
] as const;
export type Language = (typeof LANGUAGES)[number]["value"];

const KEY = "bloom.language";
const LOADERS: Record<Exclude<Language, "en">, () => Promise<{ default: Record<string, string> }>> = {
    nl: () => import("./locales/nl.json"),
    fr: () => import("./locales/fr.json"),
    de: () => import("./locales/de.json"),
};

let messages: Record<string, string> = {};

export function currentLanguage(): Language {
    try {
        const stored = localStorage.getItem(KEY);
        return LANGUAGES.find(l => l.value === stored)?.value ?? "en";
    } catch {
        return "en";   // no storage (private mode, tests)
    }
}

/** For `toLocaleDateString` and friends. */
export const locale = (): string => LANGUAGES.find(l => l.value === currentLanguage())!.locale;

/** The weekday `day` days after Monday (0 to 6), in the chosen language. */
export const weekdayName = (day: number, style: "long" | "short" | "narrow" = "long"): string =>
    new Date(2024, 0, 1 + day).toLocaleDateString(locale(), { weekday: style });   // 1 January 2024 was a Monday

const ZONE_KEY = "bloom.timeZone";

/** The time zone the person chose on this device, or "" for the device's own. */
export function chosenTimeZone(): string {
    try { return localStorage.getItem(ZONE_KEY) ?? ""; } catch { return ""; }
}

/** The IANA zone Bloom reports to the server (days, recap emails, imports): the chosen one, else the device's. */
export function timeZone(): string {
    return chosenTimeZone() || Intl.DateTimeFormat().resolvedOptions().timeZone;
}

export function setTimeZone(zone: string): void {
    if (zone) localStorage.setItem(ZONE_KEY, zone); else localStorage.removeItem(ZONE_KEY);
}

/** Loads the chosen language; called once before the first render. */
export async function loadLanguage(): Promise<void> {
    const language = currentLanguage();
    document.documentElement.lang = language;
    if (language !== "en") messages = (await LOADERS[language]()).default;
}

export function setLanguage(language: Language): void {
    localStorage.setItem(KEY, language);
    window.location.reload();
}

/** The text in the chosen language; `{name}` is filled from `params`. */
export function t(text: string, params?: Record<string, string | number>): string {
    const translated = messages[text] ?? text;
    return params ? translated.replace(/\{(\w+)\}/g, (all, name: string) => String(params[name] ?? all)) : translated;
}

/** `t` for a counted thing: `one` or `many`, with `{count}` filled in. Pass `shown` when the number is formatted. */
export function tn(n: number, one: string, many: string, shown: string | number = n): string {
    return t(n === 1 ? one : many, { count: shown });
}
