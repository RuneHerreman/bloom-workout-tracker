// @vitest-environment jsdom
import { act, createElement, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_PREFERENCES } from "../../settings/defaults.ts";
import OverlayPicker from "./OverlayPicker.tsx";
import { useOverlay, type OverlayState } from "./useOverlay.ts";

const preferences = vi.hoisted(() => ({ hide: false }));
const getHealth = vi.hoisted(() => vi.fn());
vi.mock("../../../context/PreferencesContext.tsx", () => ({
    usePreferences: () => ({ preferences: { ...DEFAULT_PREFERENCES, privacy: { ...DEFAULT_PREFERENCES.privacy, hideSensitiveNumbers: preferences.hide } } }),
}));
vi.mock("../../health/api.ts", () => ({ getHealth, peekHealth: () => undefined, getActiveMinutes: vi.fn() }));
vi.mock("../../body/api.ts", () => ({ getBody: () => Promise.resolve([{ date: "2026-12-01", weightKg: 80, bodyFatPct: null }]), peekBody: () => undefined, localToday: () => "2026-12-30" }));

const starts = ["2026-12-01", "2026-12-02", "2026-12-03"];
let state: OverlayState | null, search: string;
function Page() {
    const address = useLocation().search;
    const shown = useOverlay("sleep", { starts, bucket: "Day", today: "2026-12-30" });
    useEffect(() => { search = address; state = shown; });
    return shown && createElement(OverlayPicker, { state: shown });
}
async function open(address: string) {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    const box = document.body.appendChild(document.createElement("div"));
    await act(async () => createRoot(box).render(createElement(MemoryRouter, { initialEntries: [address] }, createElement(Page))));
    return box;
}

beforeEach(() => {
    preferences.hide = false;
    document.body.replaceChildren();
    getHealth.mockReset().mockResolvedValue({ activity: [], sleep: [], heartRate: [], heart: [
        { date: "2026-12-01", source: "Garmin", restingHr: 50, hrvRmssdMs: 60 }, { date: "2026-12-03", source: "Garmin", restingHr: 54, hrvRmssdMs: 70 }] });
});

describe("a second metric behind a graph", () => {
    it("starts without one and loads nothing until one is picked", async () => {
        const box = await open("/?range=1M");
        expect(state!.overlay).toBeNull();
        expect(getHealth).not.toHaveBeenCalled();
        expect(box.textContent).toBe("Compare with");
    });

    it("reads its value per point with the unit, and a dash where it has none", async () => {
        await open("/?range=1M&over=hrv");
        expect(starts.map((_, i) => state!.overlay!.at(i))).toEqual([{ value: "60", unit: "ms" }, { value: "–" }, { value: "70", unit: "ms" }]);
        expect(state!.overlay!.rest).toEqual({ label: "HRV, average", value: "65", unit: "ms" });
        expect(state!.overlay!.chart!.points.map(p => p.value)).toEqual([60, null, 70]);
        expect(state!.overlay!.row({ key: "2026-12-03", label: "", value: "" })).toBe("70 ms");
    });

    it("takes the place of the first when another is picked, and goes with one tap", async () => {
        const box = await open("/?range=1M&over=hrv");
        await act(async () => state!.pick("resting-hr"));
        expect(state!.picked!.key).toBe("resting-hr");
        expect(search).toBe("?range=1M&over=resting-hr");
        await act(async () => box.querySelector<HTMLButtonElement>("[aria-label='Remove Resting heart rate']")!.click());
        expect(state!.overlay).toBeNull();
        expect(search).toBe("?range=1M");
    });

    it("keeps the shape but not the numbers with sensitive numbers hidden", async () => {
        preferences.hide = true;
        await open("/?over=weight");
        expect(state!.overlay!.at(0)).toEqual({ value: "Hidden" });
        expect(state!.overlay!.rest.value).toBe("Hidden");
        expect(state!.overlay!.chart!.points[0].value).toBe(80);
    });

    it("ignores the page's own metric in the address", async () => {
        await open("/?over=sleep");
        expect(state!.overlay).toBeNull();
    });
});
