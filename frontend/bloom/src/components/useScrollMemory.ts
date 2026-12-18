import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";
import { useLocation, useNavigationType } from "react-router-dom";

/** Per history entry: the page it was opened from, so a back button can step back instead of opening it anew. */
const openedFrom = new Map<string, { pathname: string; search: string }>();

/** Whether the current entry was opened from `to` (a path, optionally with its query), so going back returns there. */
export function cameFrom(key: string, to: string) {
    const from = openedFrom.get(key);
    return !!from && (from.pathname + from.search === to || from.pathname === to);
}

/** How long a page may take to grow tall enough (its data, a lazy chunk) before we give up on the old spot. */
const SETTLE_MS = 1500;

/**
 * The app scrolls inside `<main>`, not the window, so the router's own scroll restoration can't reach it.
 * Back and forward put you where you were on that page; opening another page starts at the top.
 */
export function useScrollMemory(scroller: RefObject<HTMLElement | null>) {
    const location = useLocation();
    const type = useNavigationType();
    const spots = useRef(new Map<string, number>());
    const current = useRef(location.key);
    const last = useRef({ pathname: location.pathname, search: location.search });

    // Remember where each history entry was scrolled to, under its own key.
    useEffect(() => {
        const el = scroller.current;
        if (!el) return;
        const save = () => spots.current.set(current.current, el.scrollTop);
        el.addEventListener("scroll", save, { passive: true });
        return () => el.removeEventListener("scroll", save);
    }, [scroller]);

    useLayoutEffect(() => {
        const el = scroller.current;
        const samePage = last.current.pathname === location.pathname;
        // A replaced entry (a range or filter change) is still the same visit: it keeps where it came from.
        const from = type === "PUSH" ? last.current : type === "REPLACE" ? openedFrom.get(current.current) : undefined;
        if (from) openedFrom.set(location.key, from);
        current.current = location.key;
        last.current = { pathname: location.pathname, search: location.search };
        // Changing what one page shows (its range, a picked lift) leaves you where you are.
        if (!el || (type !== "POP" && samePage)) return;
        const target = type === "POP" ? spots.current.get(location.key) ?? 0 : 0;
        el.scrollTop = target;
        if (target === 0) return;
        // The page may still be loading (a skeleton, then its cards): keep trying until it is tall enough,
        // and stop as soon as the user scrolls themselves.
        let frame = 0;
        const until = performance.now() + SETTLE_MS;
        const stop = () => cancelAnimationFrame(frame);
        const step = () => {
            if (el.scrollHeight - el.clientHeight >= target) { el.scrollTop = target; return; }
            el.scrollTop = target;
            if (performance.now() < until) frame = requestAnimationFrame(step);
        };
        frame = requestAnimationFrame(step);
        el.addEventListener("wheel", stop, { passive: true, once: true });
        el.addEventListener("touchstart", stop, { passive: true, once: true });
        return () => { stop(); el.removeEventListener("wheel", stop); el.removeEventListener("touchstart", stop); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs per history entry, reading its path then
    }, [location.key, type, scroller]);
}
