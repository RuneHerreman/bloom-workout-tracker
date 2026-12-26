import { BREAKPOINTS } from "./breakpoints.ts";

/**
 * How big Bloom is on this device: the root font size, in % of the browser's own. Picked once from the screen, on the
 * first visit, then the user's (Preferences → Display size). It doesn't follow the window, so browser zoom keeps working.
 */
export const DISPLAY_SIZES = [90, 100, 110, 125, 150, 175, 200] as const;

const KEY = "bloom.displaySize";

/** What fills a screen like 100% fills a laptop's. Both sides count: an ultrawide is no 4K screen. */
const FOR_SCREEN: [width: number, height: number, size: number][] = [
    [3600, 1900, 200],
    [3000, 1700, 175],
    [2400, 1250, 150],
    [2100, 1150, 125],
    [1900, 1000, 110],
];

export const sizeForScreen = (width: number, height: number) =>
    FOR_SCREEN.find(([w, h]) => width >= w && height >= h)?.[2] ?? 100;

/**
 * The biggest size the layout has room for. Media queries look at the window, not at the root size, so a page may only
 * grow until it's as cramped as at the bottom of its breakpoint band. Zooming in never makes it smaller.
 */
export function roomFor(windowWidth: number): number {
    const bottom = Object.values(BREAKPOINTS).filter(b => b <= BREAKPOINTS.xl && b < windowWidth).at(-1) ?? 320;
    return Math.max(100, Math.floor((windowWidth / bottom) * 100));
}

let chosen = 100;
/** The browser's own font size against the usual 16px: with a bigger one, less fits. */
let browserFont = 1;

const room = () => roomFor(window.innerWidth / browserFont);

function apply() {
    document.documentElement.style.fontSize = `${Math.min(chosen, room())}%`;
}

const store = (size: number) => { try { localStorage.setItem(KEY, String(size)); } catch { /* private mode: picked again next time */ } };

/** Before the first render, so nothing changes size on screen. */
export function startDisplaySize() {
    browserFont = (parseFloat(getComputedStyle(document.documentElement).fontSize) || 16) / 16;
    let saved = 0;
    try { saved = Number(localStorage.getItem(KEY)); } catch { /* private mode */ }
    if ((DISPLAY_SIZES as readonly number[]).includes(saved)) chosen = saved;
    else {
        // Already zoomed in to make Bloom bigger? Then that counts, or it would become bigger twice.
        const zoomed = window.outerWidth ? Math.min(1, window.innerWidth / window.outerWidth) : 1;
        chosen = sizeForScreen(window.screen.width * zoomed, window.screen.height * zoomed);
        store(chosen);
    }
    apply();
    window.addEventListener("resize", apply);
}

export const displaySize = () => chosen;

/** The sizes that make a difference in this window, and the chosen one. */
export const availableSizes = () => DISPLAY_SIZES.filter(s => s === chosen || s <= room());

export function setDisplaySize(size: number) {
    chosen = size;
    store(size);
    apply();
    // Charts measure the root again on a resize (useRootScale).
    window.dispatchEvent(new Event("resize"));
}
