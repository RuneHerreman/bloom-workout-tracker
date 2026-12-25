import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import { focusables, useFocusTrap } from "../../hooks/useFocusTrap.ts";
import { useBelow } from "../../hooks/useBelow.ts";
import Overlay from "../general/OverlayComponent.tsx";
import { X } from "../icons/index.tsx";
import { t } from "../../i18n/index.ts";
import "./ui.css";

interface SheetProps {
    title: string;
    onClose: () => void;
    children: ReactNode;
    /** The whole element the sheet belongs to. The popover hangs from it; a phone ignores it. */
    anchor: RefObject<HTMLElement | null>;
    /** Popover width in rem on wide screens. */
    width?: number;
    /** A line under the title on phones (the bottom sheet's header). */
    subtitle?: string;
    /** Styles the phone's bottom sheet panel. */
    panelClassName?: string;
    /** What a phone shows instead of `children`, when a bottom sheet wants different controls (a slider for a meter). */
    phoneChildren?: ReactNode;
    /** The popover shows no heading (a menu of actions or options); the title still names it, and the phone sheet shows it. */
    menu?: boolean;
}

/**
 * The one popup: a bottom sheet at ≤768 (built on `Overlay`) and an anchored popover above that: `--shadow-pop`, a 1px border
 * and no caret, a focus trap, Escape and an outside click close it, it flips above when there is no room and follows
 * scroll and resize. Render it only while it is open.
 */
function Sheet({ title, onClose, children, anchor, width = 20, subtitle, panelClassName, phoneChildren, menu }: SheetProps) {
    const phone = useBelow("md");
    // Portalled: the sheet is opened from inside cards and lists whose layout (grids, clipping) would otherwise box it in.
    return phone
        ? createPortal(<Overlay title={title} subtitle={subtitle} panelClassName={panelClassName} onClose={onClose} grow={!menu}>{phoneChildren ?? children}</Overlay>, document.body)
        // In a portal: an ancestor with a container query or a transform would otherwise hold (and clip) the fixed popover.
        : createPortal(<Popover title={title} onClose={onClose} anchor={anchor} width={width} menu={menu}>{children}</Popover>, document.body);
}

function Popover({ title, onClose, children, anchor, width, menu }: Pick<SheetProps, "title" | "onClose" | "children" | "anchor" | "menu"> & { width: number }) {
    const ref = useRef<HTMLDivElement>(null);
    const titleId = useId();
    const [pos, setPos] = useState<{ top: number; left: number; caret: number; above: boolean; max?: number } | null>(null);
    // Start on the first control in the body, not the close button.
    useFocusTrap(ref, onClose, root => {
        const body = root.querySelector<HTMLElement>(".ui-sheet-body");
        return body ? focusables(body)[0] : null;
    });

    useLayoutEffect(() => {
        function place() {
            const a = anchor.current?.getBoundingClientRect();
            const el = ref.current;
            if (!a || !el) return;
            const margin = 8;
            const gap = 6;
            const w = el.offsetWidth;
            // From the anchor's left edge; when that pokes out of the screen, slid back in (the caret keeps pointing at the anchor).
            const left = Math.min(Math.max(margin, a.left), window.innerWidth - w - margin);
            // Its own height, not what an earlier placement capped it to; the stylesheet's cap still holds.
            const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
            const height = Math.min(el.scrollHeight, 32 * rem, window.innerHeight - 2 * margin);
            const below = window.innerHeight - margin - a.bottom - gap;
            const above = a.top - gap - margin;
            // Below if it fits, else above; taller than both sides, the roomier one, scrolling inside.
            const onBelow = height <= below || (height > above && below >= above);
            const max = height <= (onBelow ? below : above) ? undefined : Math.floor(onBelow ? below : above);
            const shown = Math.min(height, max ?? height);
            const top = onBelow ? a.bottom + gap : Math.max(margin, a.top - shown - gap);
            const caret = Math.min(Math.max(16, a.left + Math.min(a.width, 40) / 2 - left), w - 16);
            setPos(prev => prev && prev.top === top && prev.left === left && prev.caret === caret && prev.above === !onBelow && prev.max === max
                ? prev : { top, left, caret, above: !onBelow, max });
        }
        place();
        // Content that arrives later (a list loading) changes its height: placed again.
        const resized = new ResizeObserver(place);
        if (ref.current) resized.observe(ref.current);
        document.addEventListener("scroll", place, { capture: true, passive: true });
        window.addEventListener("resize", place);
        return () => {
            document.removeEventListener("scroll", place, { capture: true });
            window.removeEventListener("resize", place);
            resized.disconnect();
        };
    }, [anchor]);

    // A click anywhere else closes it. A click on the anchor is left to the anchor's own button, which toggles.
    useEffect(() => {
        function onDown(e: PointerEvent) {
            const hit = e.target as Node;
            // A popup opened from inside this one (a date field's calendar, a select's list) is part of it.
            const nested = hit instanceof Element && hit.closest(".ui-sheet-pop, .overlay") && !hit.closest(".ui-sheet-pop")?.isSameNode(ref.current);
            if (!ref.current?.contains(hit) && !anchor.current?.contains(hit) && !nested) onClose();
        }
        document.addEventListener("pointerdown", onDown, true);
        return () => document.removeEventListener("pointerdown", onDown, true);
    }, [onClose, anchor]);

    const style = pos
        ? { top: pos.top, left: pos.left, "--caret-x": `${pos.caret}px`, "--sheet-width": `${width}rem`, ...(pos.max ? { maxHeight: pos.max } : {}) }
        : { visibility: "hidden", "--sheet-width": `${width}rem` };
    return createPortal(
        <div ref={ref} className={`ui-sheet-pop${menu ? " menu" : ""}`} role="dialog" aria-labelledby={menu ? undefined : titleId} aria-label={menu ? title : undefined} tabIndex={-1}
            data-side={pos?.above ? "above" : "below"} style={style as CSSProperties}>
            {!menu && (
                <header className="ui-sheet-head">
                    <h2 id={titleId} className="ui-sheet-title">{title}</h2>
                    <button type="button" className="overlay-close" onClick={onClose} aria-label={t("Close")}><X size={14} /></button>
                </header>
            )}
            <div className="ui-sheet-body">{children}</div>
        </div>,
        document.body,
    );
}

export default Sheet;
