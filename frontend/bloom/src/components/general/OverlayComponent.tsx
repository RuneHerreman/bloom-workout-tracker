import { useId, useRef, type ReactNode } from "react";
import { useFocusTrap, focusables } from "../../hooks/useFocusTrap.ts";
import { useBelow } from "../../hooks/useBelow.ts";
import { useSheetDrag } from "../../hooks/useSheetDrag.ts";
import { X } from "../icons/index.tsx";
import {t} from "../../i18n/index.ts";

interface OverlayProps {
    title: string;
    subtitle?: string;
    children?: ReactNode;
    onClose: () => void;
    noPadding?: boolean;
    panelClassName?: string;
    /** On phones: whether the sheet can be made full screen. A short menu can't. */
    grow?: boolean;
}

/** The one dialog: centred on wide screens, a bottom sheet from edge to edge on phones that drags to full screen or away. */

function Overlay({ title, subtitle, children, onClose, noPadding, panelClassName, grow = true }: OverlayProps) {
    const phone = useBelow("md");
    const { panel: panelRef, full, toggle, handlers } = useSheetDrag({ grow, onClose });
    const titleId = useId();
    const pressedOutside = useRef(false);
    // Start on the first control in the body, not the close button in the header; `data-start` names another place.
    useFocusTrap(panelRef, onClose, root => {
        const content = root.querySelector<HTMLElement>(".overlay-content");
        return content ? content.querySelector<HTMLElement>("[data-start]") ?? focusables(content)[0] : null;
    });
    return (
        // Only a click that starts and ends beside the panel closes it, not a drag (or a text selection) that ends there.
        <div className="overlay-backdrop"
            onPointerDown={e => { pressedOutside.current = e.target === e.currentTarget; }}
            onClick={e => { if (pressedOutside.current && e.target === e.currentTarget) onClose(); }}>
            <div
                ref={panelRef}
                className={`overlay-panel${phone && full ? " full" : ""}${panelClassName ? ` ${panelClassName}` : ""}`}
                role="dialog"
                aria-modal="true"
                aria-labelledby={titleId}
                tabIndex={-1}
                onClick={e => e.stopPropagation()}
            >
                {phone && (grow
                    ? <button type="button" className="overlay-grip" aria-label={t("Full screen")} aria-pressed={full} onClick={toggle} {...handlers} />
                    : <span className="overlay-grip" aria-hidden {...handlers} />)}
                <header className="overlay-header" {...(phone ? handlers : {})}>
                    <div>
                        <h2 id={titleId} className="overlay-title">{title}</h2>
                        {subtitle && <p className="overlay-subtitle">{subtitle}</p>}
                    </div>
                    <button className="overlay-close" onClick={onClose} aria-label={t("Close")}>
                        <X size={16} />
                    </button>
                </header>
                <div className={`overlay-content${noPadding ? " overlay-content-no-padding" : ""}`}>
                    {children}
                </div>
            </div>
        </div>
    );
}

export default Overlay;
