import "../ui/ui.css";
import { useEffect, useRef, type ReactNode } from "react";
import { useScrollFade } from "../../hooks/useScrollFade.ts";
import {t} from "../../i18n/index.ts";

/**
 * The shared segmented control: a tray with the picked option in white, flat, as radios (`.segmented` in ui.css).
 * `fill` stretches it to its container with equal options (a form field, a sheet's toolbar); `size="sm"` is the
 * compact one for a section head. `tabs` is for options that each show another view: tabs for a screen reader, one line
 * each, with room for an `icon` (left out on phones). Wider than its place, the tray scrolls and keeps the pick in view.
 */
function Segmented<T extends string>({ label, options, value, onChange, size, fill, tabs, className }: {
    label: string;
    /** `suggested`: the usual pick, marked with a small dot. */
    options: readonly { value: T; label: ReactNode; suggested?: boolean; icon?: ReactNode }[];
    value: T;
    onChange: (value: T) => void;
    size?: "sm";
    fill?: boolean;
    tabs?: boolean;
    className?: string;
}) {
    const tray = useRef<HTMLDivElement>(null);
    useScrollFade(tray, options.length);
    useEffect(() => {
        const el = tray.current;
        const picked = el?.querySelector<HTMLElement>(".segmented-item.active");
        if (!el || !picked || el.scrollWidth <= el.clientWidth) return;
        const t = el.getBoundingClientRect(), p = picked.getBoundingClientRect();
        const pad = p.height * 1.5;
        if (p.left < t.left + pad) el.scrollLeft -= t.left + pad - p.left;
        else if (p.right > t.right - pad) el.scrollLeft += p.right - t.right + pad;
    }, [value, options.length]);

    const cls = ["segmented", size === "sm" && "segmented-sm", fill && "segmented-fill", tabs && "segmented-tabs", className].filter(Boolean).join(" ");
    return (
        <div className={cls} role={tabs ? "tablist" : "radiogroup"} aria-label={label}>
            <div ref={tray} className="tray-scroll">
                {options.map(o => (
                    <button key={o.value} type="button" role={tabs ? "tab" : "radio"} {...{ [tabs ? "aria-selected" : "aria-checked"]: value === o.value }}
                        aria-description={o.suggested ? t("Suggested") : undefined}
                        className={`segmented-item${value === o.value ? " active" : ""}${o.suggested ? " suggested" : ""}`} onClick={() => onChange(o.value)}>
                        {o.icon}{typeof o.label === "string" ? <span className="ui-label">{o.label}</span> : o.label}
                    </button>
                ))}
            </div>
        </div>
    );
}

export default Segmented;
