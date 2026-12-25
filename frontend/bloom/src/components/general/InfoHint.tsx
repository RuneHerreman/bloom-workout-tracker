import { useRef, useState, type ReactNode } from "react";
import { CircleHelp, Info } from "../icons/index.tsx";
import Sheet from "../ui/Sheet.tsx";
import {t} from "../../i18n/index.ts";

interface InfoHintProps {
    /** Heading of the sheet. Without one the sheet is headed by `label`. */
    title?: string;
    /** The explanation; a function gets `close`, for content that acts and then dismisses the sheet. */
    children: ReactNode | ((close: () => void) => ReactNode);
    /** Accessible label for the trigger icon. */
    label?: string;
    size?: number;
    /** A "?" instead of the "i": how a number was worked out, rather than what a word means. */
    help?: boolean;
}

/**
 * Small "i" trigger that explains a term. A tap or click opens a `Sheet`: a bottom sheet on phones, a popover with a
 * caret above that. Escape, an outside click or the trigger again closes it.
 */
function InfoHint({ title, children, label = t("More info"), size = 12, help }: InfoHintProps) {
    const [open, setOpen] = useState(false);
    const close = () => setOpen(false);
    const triggerRef = useRef<HTMLButtonElement>(null);
    // The sheet is portalled, but React still bubbles its events to the parents of the trigger (a label, a link, a
    // button): stop them here so using the sheet never counts as a click on those.
    return (
        <span className="info-hint" onClick={e => e.stopPropagation()}>
            <button
                ref={triggerRef}
                type="button"
                className={`info-hint-trigger${open ? " open" : ""}`}
                aria-label={label}
                aria-expanded={open}
                aria-haspopup="dialog"
                onClick={() => setOpen(o => !o)}
            >
                {help ? <CircleHelp size={size} /> : <Info size={size} />}
            </button>
            {open && (
                <Sheet title={title ?? label} anchor={triggerRef} onClose={() => setOpen(false)} width={18}>
                    <div className="info-hint-body">{typeof children === "function" ? children(close) : children}</div>
                </Sheet>
            )}
        </span>
    );
}

export default InfoHint;
