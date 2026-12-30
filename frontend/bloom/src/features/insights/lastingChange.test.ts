// @vitest-environment jsdom
import { act, createElement, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_PREFERENCES } from "../settings/defaults.ts";
import { lastingChangeText, useLastingChange, WATCHED } from "./lastingChange.ts";
import type { MetricKey } from "./metrics.ts";
import text from "./lastingChange.ts?raw";
import page from "./metric/MetricPage.tsx?raw";
import section from "../methods/LastingChangesSection.tsx?raw";
import registry from "../settings/registry.ts?raw";
import nl from "../../i18n/locales/nl.json";
import fr from "../../i18n/locales/fr.json";
import de from "../../i18n/locales/de.json";

const settings = vi.hoisted(() => ({ on: true, health: true }));
const fetched = vi.hoisted(() => vi.fn());
vi.mock("../../assets/js/data/apiClient.ts", async original => ({ ...(await original<object>()), fetchFromServer: fetched }));
vi.mock("../../context/PreferencesContext.tsx", () => ({
    usePreferences: () => ({ preferences: {
        ...DEFAULT_PREFERENCES,
        modules: { ...DEFAULT_PREFERENCES.modules, healthData: settings.health },
        feedback: { ...DEFAULT_PREFERENCES.feedback, lastingChanges: settings.on },
    } }),
}));

const year = new Date().getFullYear();

describe("a lasting change in words", () => {
    it("says what changed and since when, in the metric's own unit", () => {
        const since = `${year}-03-12`;
        expect(lastingChangeText("resting-hr", { since, before: 57.5, after: 52.6 })).toBe("Lower since 12 Mar: 53 bpm, before 58 bpm");
        expect(lastingChangeText("hrv", { since, before: 54, after: 64.4 })).toBe("Higher since 12 Mar: 64 ms, before 54 ms");
        expect(lastingChangeText("sleep", { since, before: 420, after: 455 })).toBe("Longer since 12 Mar: 7h 35m, before 7h 00m");
        expect(lastingChangeText("sleep", { since, before: 455, after: 420 })).toBe("Shorter since 12 Mar: 7h 00m, before 7h 35m");
        expect(lastingChangeText("respiratory-rate", { since, before: 14.1, after: 15 })).toBe("Higher since 12 Mar: 15.0 per min, before 14.1 per min");
        expect(lastingChangeText("steps", { since: "2020-03-12", before: 5528, after: 9170 })).toBe("Higher since 12 Mar 2020: 9,170, before 5,528");
    });

    const keys = (source: string) => [...source.matchAll(/\bt\("((?:[^"\\]|\\.)*)"/g)].map(m => JSON.parse(`"${m[1]}"`) as string);
    const entry = registry.slice(registry.indexOf('key: "lastingChanges"'));
    const copy = [...keys(text), ...keys(page.slice(page.indexOf("...(change ?"), page.indexOf("lasting-changes"))), ...keys(section), ...keys(entry.slice(0, entry.indexOf("},")))];

    it.each([
        ["English", null, /\b(because|caused?|causes|due to|thanks to|reason|explain\w*|led to|leads to|makes?|made)\b/i],
        ["Dutch", nl, /omdat|doordat|oorzaak|veroorza|dankzij|reden|verkla|leidt|\bdoor je\b/i],
        ["French", fr, /parce que|\bcause|causé|grâce à|raison|expliqu|à cause|entraîn/i],
        ["German", de, /\bweil\b|ursache|verursach|dank |grund|erklär|führt zu|wegen/i],
    ])("never says why, in %s", (_, locale, banned) => {
        expect(copy.length).toBeGreaterThan(18);
        const words = copy.map(k => locale ? (locale as Record<string, string>)[k] ?? `missing: ${k}` : k);
        expect(words.filter(w => banned.test(w) || w.startsWith("missing: "))).toEqual([]);
    });
});

describe("on a graph", () => {
    const seen = vi.fn<(change: ReturnType<typeof useLastingChange>) => void>();
    const shown = () => seen.mock.lastCall![0];
    // Every test its own dates: answers are kept for the session.
    let from = 0;
    async function open(metric: MetricKey | null) {
        (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
        const start = `2026-01-0${++from}`;
        const Page = () => {
            const change = useLastingChange(metric, start, "2026-06-30");
            useEffect(() => { seen(change); });
            return null;
        };
        await act(async () => createRoot(document.createElement("div")).render(createElement(Page)));
    }
    beforeEach(() => { Object.assign(settings, { on: true, health: true }); fetched.mockReset().mockResolvedValue({ change: { since: "2026-03-12", before: 420, after: 450 } }); });

    it("draws both levels from the day it started, sleep in hours", async () => {
        await open("sleep");
        expect(fetched).toHaveBeenCalledWith("health/lasting-change?metric=Sleep&from=2026-01-01&to=2026-06-30", "GET");
        expect(shown()!.step).toMatchObject({ before: 7, after: 7.5 });
        expect(shown()!.step.at - shown()!.step.from).toBe(60 * 86_400_000);
    });

    it("shows nothing without one", async () => {
        fetched.mockResolvedValue({ change: null });
        await open("hrv");
        expect(shown()).toBeNull();
    });

    it("asks for nothing with the setting or Health data off, or on another metric", async () => {
        settings.on = false; await open("sleep");
        Object.assign(settings, { on: true, health: false }); await open("sleep");
        settings.health = true; await open("weight"); await open(null);
        expect(fetched).not.toHaveBeenCalled();
        expect(Object.keys(WATCHED)).toEqual(["resting-hr", "hrv", "sleep", "respiratory-rate", "steps"]);
    });
});
