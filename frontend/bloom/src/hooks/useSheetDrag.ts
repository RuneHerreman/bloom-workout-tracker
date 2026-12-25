import { useCallback, useRef, useState, type PointerEvent } from "react";
import { flushSync } from "react-dom";

/** How far (in CSS pixels) a finger moves before it's a drag, and before letting go does something. */
const START = 6;
const COMMIT = 56;
/** Pixels per millisecond: a flick counts, however short. */
const FLICK = 0.5;

interface SheetDragOptions {
    /** Dragging up (or a tap on the grip) makes the sheet full screen. */
    grow: boolean;
    onClose: () => void;
}

/**
 * Dragging a phone's bottom sheet by its top: up for full screen, down to shrink it again or close it.
 * `toggle` does the same without dragging (WCAG 2.5.7).
 */
export function useSheetDrag({ grow, onClose }: SheetDragOptions) {
    const panel = useRef<HTMLDivElement>(null);
    const [full, setFull] = useState(false);
    const drag = useRef<{ y: number; height: number; at: number; moved: boolean } | null>(null);
    const dragged = useRef(false);

    /** To the other size, sliding from whatever height it has now. */
    const change = useCallback((next: boolean) => {
        const el = panel.current;
        if (!el) return;
        const from = el.offsetHeight;
        el.style.height = el.style.maxHeight = el.style.transition = "";
        flushSync(() => setFull(next));
        const to = el.offsetHeight;
        if (from === to || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
        el.animate([{ height: `${from}px`, maxHeight: "none" }, { height: `${to}px`, maxHeight: "none" }], { duration: 200, easing: "ease-out" });
    }, []);

    function onPointerDown(e: PointerEvent<HTMLElement>) {
        dragged.current = false;
        if (!e.isPrimary || !panel.current || (e.target as Element).closest("button:not(.overlay-grip), a, input, select, textarea")) return;
        drag.current = { y: e.clientY, height: panel.current.offsetHeight, at: e.timeStamp, moved: false };
        // From the first press: a quick mouse is past the small grip before it has moved far enough to count.
        e.currentTarget.setPointerCapture(e.pointerId);
    }

    function onPointerMove(e: PointerEvent<HTMLElement>) {
        const d = drag.current, el = panel.current;
        if (!d || !el) return;
        const by = e.clientY - d.y;
        if (!d.moved) {
            if (Math.abs(by) < START) return;
            d.moved = dragged.current = true;
        }
        const resizing = full ? by > 0 : by < 0 && grow;
        el.style.height = resizing ? `${Math.min(d.height - by, window.innerHeight)}px` : "";
        el.style.maxHeight = resizing ? "none" : "";
        el.style.translate = !full && by > 0 ? `0 ${by}px` : "";
    }

    function onPointerUp(e: PointerEvent<HTMLElement>) {
        const d = drag.current, el = panel.current;
        drag.current = null;
        if (!d?.moved || !el) return;
        const by = e.clientY - d.y;
        const speed = by / Math.max(1, e.timeStamp - d.at);
        const down = by > COMMIT || speed > FLICK, up = by < -COMMIT || speed < -FLICK;
        const cancelled = e.type === "pointercancel";
        if (!cancelled && !full && down) { onClose(); return; }
        if (el.style.translate) {
            el.animate([{ translate: el.style.translate }, { translate: "0 0" }], { duration: 160, easing: "ease-out" });
            el.style.translate = "";
        }
        change(cancelled ? full : full ? !down : up && grow);
    }

    return {
        panel,
        full,
        /** For the grip's click: a drag that ends on it isn't a tap. */
        toggle: () => { if (!dragged.current) change(!full); },
        handlers: { onPointerDown, onPointerMove, onPointerUp, onPointerCancel: onPointerUp },
    };
}
