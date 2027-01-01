import { useId, useLayoutEffect, useRef, useState, type ReactElement, cloneElement } from "react";
import { createPortal } from "react-dom";
import "./ui.css";

/**
 * A short label that appears on hover or keyboard focus (never on touch): for icon-only buttons and truncated text.
 * Not for explanations; those go in an `InfoHint`. Drawn on the page's top layer (a portal at a fixed spot), so a
 * sidebar that clips or a neighbouring button never covers it; near the top of the screen it flips below.
 */
export type TooltipSide = "top" | "bottom" | "right";

function Tooltip({ text, children, side = "top" }: { text: string; children: ReactElement<Record<string, unknown>>; side?: TooltipSide }) {
    const id = useId();
    const ref = useRef<HTMLSpanElement>(null);
    const tipRef = useRef<HTMLSpanElement>(null);
    const [at, setAt] = useState<{ x: number; y: number; where: TooltipSide } | null>(null);
    // Centred on its anchor, but never past the screen's edge (an icon button in a corner).
    useLayoutEffect(() => {
        const tip = tipRef.current;
        if (!tip) return;
        tip.style.marginLeft = "0px";
        const r = tip.getBoundingClientRect(), pad = 8;
        const shift = r.right > innerWidth - pad ? innerWidth - pad - r.right : r.left < pad ? pad - r.left : 0;
        tip.style.marginLeft = `${shift}px`;
    }, [at]);
    function show() {
        const r = ref.current?.getBoundingClientRect();
        if (!r) return;
        if (side === "right") { setAt({ x: r.right + 6, y: r.top + r.height / 2, where: side }); return; }
        const below = side === "bottom" || r.top < 40;
        setAt({ x: r.left + r.width / 2, y: below ? r.bottom + 6 : r.top - 6, where: below ? "bottom" : "top" });
    }
    return (
        <span ref={ref} className="ui-tip-anchor"
            onPointerEnter={e => { if (e.pointerType === "mouse") show(); }}
            onPointerLeave={() => setAt(null)}
            onFocus={e => { if ((e.target as HTMLElement).matches(":focus-visible")) show(); }}
            onBlur={() => setAt(null)}
            onKeyDown={e => { if (e.key === "Escape") setAt(null); }}>
            {cloneElement(children, { "aria-describedby": at ? id : undefined })}
            {at && createPortal(
                <span ref={tipRef} id={id} role="tooltip" className={`ui-tip ${at.where}`} style={{ left: at.x, top: at.y }}>{text}</span>,
                document.body,
            )}
        </span>
    );
}

export default Tooltip;
