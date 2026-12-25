import "../ui/ui.css";
import type { ReactNode } from "react";
import {t} from "../../i18n/index.ts";

/**
 * The shared segmented control: a tray with the picked option in white, flat, as radios (`.segmented` in ui.css).
 * `fill` stretches it to its container with equal options (a form field, a sheet's toolbar); `size="sm"` is the
 * compact one for a section head.
 */
function Segmented<T extends string>({ label, options, value, onChange, size, fill, className }: {
    label: string;
    /** `suggested`: the usual pick, marked with a small dot. */
    options: readonly { value: T; label: ReactNode; suggested?: boolean }[];
    value: T;
    onChange: (value: T) => void;
    size?: "sm";
    fill?: boolean;
    className?: string;
}) {
    const cls = ["segmented", size === "sm" && "segmented-sm", fill && "segmented-fill", className].filter(Boolean).join(" ");
    return (
        <div className={cls} role="radiogroup" aria-label={label}>
            {options.map(o => (
                <button key={o.value} type="button" role="radio" aria-checked={value === o.value}
                    aria-description={o.suggested ? t("Suggested") : undefined}
                    className={`segmented-item${value === o.value ? " active" : ""}${o.suggested ? " suggested" : ""}`} onClick={() => onChange(o.value)}>
                    {typeof o.label === "string" ? <span className="ui-label">{o.label}</span> : o.label}
                </button>
            ))}
        </div>
    );
}

export default Segmented;
