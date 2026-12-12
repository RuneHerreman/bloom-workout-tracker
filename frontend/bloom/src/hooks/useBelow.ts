import { useSyncExternalStore } from "react";
import { below, type Breakpoint } from "../utils/breakpoints.ts";

/** True while the viewport is at or below a breakpoint (the same "max-width" convention as the CSS). */
export function useBelow(bp: Breakpoint): boolean {
    const query = below(bp);
    return useSyncExternalStore(
        cb => { const mq = matchMedia(query); mq.addEventListener("change", cb); return () => mq.removeEventListener("change", cb); },
        () => matchMedia(query).matches,
        () => false,
    );
}
