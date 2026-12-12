import { useId, useState, type ReactElement, cloneElement } from "react";
import "./ui.css";

/**
 * A short label that appears on hover or keyboard focus (never on touch): for icon-only buttons and truncated text.
 * Not for explanations; those go in an `InfoHint`.
 */
function Tooltip({ text, children, side = "top" }: { text: string; children: ReactElement<Record<string, unknown>>; side?: "top" | "bottom" }) {
    const id = useId();
    const [show, setShow] = useState(false);
    return (
        <span className="ui-tip-anchor"
            onPointerEnter={e => { if (e.pointerType === "mouse") setShow(true); }}
            onPointerLeave={() => setShow(false)}
            onFocus={e => { if ((e.target as HTMLElement).matches(":focus-visible")) setShow(true); }}
            onBlur={() => setShow(false)}
            onKeyDown={e => { if (e.key === "Escape") setShow(false); }}>
            {cloneElement(children, { "aria-describedby": show ? id : undefined })}
            {show && <span id={id} role="tooltip" className={`ui-tip ${side}`}>{text}</span>}
        </span>
    );
}

export default Tooltip;
