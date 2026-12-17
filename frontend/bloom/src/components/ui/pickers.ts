import { locale } from "../../i18n/index.ts";
// When Bloom draws a picker itself and when the browser's own is the better one, and how a picked date reads.

/**
 * Where the open list can be styled (`appearance: base-select`, Chromium) or on a touch screen (the phone's own wheel is
 * the better picker), the native element. Elsewhere (Firefox, Safari on a desktop) Bloom draws the list itself, so every
 * dropdown looks the same in every browser.
 */
export function nativeListLooksRight(): boolean {
    if (typeof window === "undefined") return true;
    // Chromium (and so the e2e suite) styles the native list; this shows the drawn one there too, to test it.
    try { if (localStorage.getItem("bloom.drawnSelect") === "1") return false; } catch { /* private mode */ }
    const styled = typeof CSS !== "undefined" && CSS.supports?.("appearance", "base-select");
    const touch = window.matchMedia?.("(pointer: coarse)").matches ?? false;
    return !!styled || touch;
}


const parts = (s: string) => { const [y, m, d] = s.split("-").map(Number); return { y, m: m - 1, d }; };

/** "12 Dec 2026": how a picked date reads in the field. */
export function formatDate(s: string): string {
    const { y, m, d } = parts(s);
    return new Date(y, m, d).toLocaleDateString(locale(), { day: "numeric", month: "short", year: "numeric" });
}

/** On a touch screen the phone's own date wheel beats any drawn calendar. */
export function nativeDatePicker(): boolean {
    return typeof window !== "undefined" && (window.matchMedia?.("(pointer: coarse)").matches ?? false);
}

