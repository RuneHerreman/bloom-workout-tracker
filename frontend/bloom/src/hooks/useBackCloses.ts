import { useEffect, useRef } from "react";

/** How many popups are open, outermost first: each gets its own history entry at its depth. */
let open = 0;

/**
 * Back (the phone's back gesture, the browser's button) closes the popup instead of leaving the page under it: opening
 * pushes a history entry on the same URL, Back pops it and closes. Closing it any other way (×, Escape, saving) takes
 * that entry back off, so the next Back leaves the page as usual. Nested popups close one per Back, innermost first.
 */
export function useBackCloses(onClose: () => void, enabled = true) {
    const close = useRef(onClose);
    useEffect(() => { close.current = onClose; });

    useEffect(() => {
        if (!enabled) return;
        const depth = ++open;
        const current = () => (window.history.state?.bloomPopup as number | undefined) ?? 0;
        // React's development double mount opens it twice: reuse the entry the first mount pushed.
        if (current() < depth) window.history.pushState({ ...window.history.state, bloomPopup: depth }, "");
        const onPop = () => { if (current() < depth) close.current(); };
        window.addEventListener("popstate", onPop);
        return () => {
            window.removeEventListener("popstate", onPop);
            open--;
            // After this commit: a remount (development) keeps the entry; a navigation that already moved on keeps its own.
            setTimeout(() => { if (open < depth && current() === depth) window.history.back(); }, 0);
        };
    }, [enabled]);
}
