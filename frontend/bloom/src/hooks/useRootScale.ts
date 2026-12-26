import { useSyncExternalStore } from "react";

/** How big a rem is now, in sixteenths: 1 when it's 16px, 1.5 at a display size of 150% (utils/displaySize.ts) or with a bigger browser font. */
export const rootScale = () => (parseFloat(getComputedStyle(document.documentElement).fontSize) || 16) / 16;

const subscribe = (onChange: () => void) => {
    window.addEventListener("resize", onChange);
    return () => window.removeEventListener("resize", onChange);
};

/** The same, kept up to date: for what CSS can't size in rem (a chart library's axis, a pointer's place on a drawing). */
export const useRootScale = () => useSyncExternalStore(subscribe, rootScale, () => 1);
