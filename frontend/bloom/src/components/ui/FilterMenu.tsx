import { useRef, useState, type ReactNode } from "react";
import { Check, ChevronDown, ListFilter } from "../icons/index.tsx";
import Tooltip from "./Tooltip.tsx";
import Sheet from "./Sheet.tsx";
import "./ui.css";
import {t} from "../../i18n/index.ts";

interface FilterMenuProps<T extends string> {
    /** The trigger's text and the sheet's title ("Type", "Muscles"). */
    label: string;
    options: readonly { value: T; label: string; count?: number }[];
    selected: readonly T[];
    onChange: (selected: T[]) => void;
    /** One choice only: picking closes the menu. */
    single?: boolean;
    /** The icon before the label (default: a filter funnel; `null` for none). */
    icon?: ReactNode;
    /** Show only the label, never what is picked (a column picker). */
    plain?: boolean;
    /** Only the funnel (and how many are picked), for narrow spots such as a list sidebar. */
    iconOnly?: boolean;
    /** `tray`: flat, like the items of the `Segmented` it sits next to (a chart's range tray). */
    look?: "tray";
    /** A setting that always has a value (sort order, rows per page): it says what is picked but isn't highlighted like an active filter. */
    setting?: boolean;
    /** A trigger of the caller's own (a day tile that opens its picker): what it shows (also its name) and its class; `label` titles the sheet. */
    trigger?: { content: ReactNode; className?: string };
}

/**
 * A button that opens a list to pick from: several (checkboxes) or one. The button says what is picked
 * ("Type: Strength", "Muscles · 3"). A bottom sheet on phones, a popover wider.
 */
function FilterMenu<T extends string>({ label, options, selected, onChange, single, icon, plain, iconOnly, look, setting, trigger }: FilterMenuProps<T>) {
    const [open, setOpen] = useState(false);
    const ref = useRef<HTMLButtonElement>(null);
    const picked = options.filter(o => selected.includes(o.value));
    const summary = plain || picked.length === 0 ? null : picked.length === 1 ? picked[0].label : `${picked.length}`;
    function toggle(v: T) {
        if (single) { onChange(selected.includes(v) ? [] : [v]); setOpen(false); return; }
        onChange(selected.includes(v) ? selected.filter(s => s !== v) : [...selected, v]);
    }
    return (
        <>
            {trigger ? (
                <button ref={ref} type="button" className={trigger.className} aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(o => !o)}>
                    {trigger.content}
                </button>
            ) : iconOnly ? (
                <Tooltip text={picked.length ? `${label}: ${picked.map(p => p.label).join(", ")}` : t("Filter by {value}", { value: label.toLowerCase() })}>
                    <button ref={ref} type="button" className={`ui-btn secondary icon-only ui-filter${picked.length ? " active" : ""}`}
                        aria-label={t("Filter by {value}", { value: label.toLowerCase() })} aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(o => !o)}>
                        {icon !== undefined ? icon : <ListFilter aria-hidden />}
                        {picked.length > 0 && <span className="ui-filter-count">{picked.length}</span>}
                    </button>
                </Tooltip>
            ) : (
            <button ref={ref} type="button" className={`ui-btn ${look === "tray" ? "ui-filter-tray" : "secondary"} ui-filter${summary && look !== "tray" && !setting ? " active" : ""}`} aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(o => !o)}
                aria-label={look === "tray" ? (summary ? `${label}: ${summary}` : label) : undefined}>
                {icon !== undefined ? icon : <ListFilter aria-hidden />}
                {/* A tray on a phone shows only what is picked ("Daily"), so it fits beside the ranges. */}
                <span className="ui-btn-label"><span className="ui-filter-key">{label}{summary && ": "}</span>{summary && <span className="ui-filter-value">{summary}</span>}</span>
                <ChevronDown aria-hidden />
            </button>
            )}
            {open && (
                <Sheet title={label} anchor={ref} onClose={() => setOpen(false)} width={15} menu>
                    <ul className="ui-menu-list" role={single ? "listbox" : "group"} aria-label={label}>
                        {options.map(o => {
                            const on = selected.includes(o.value);
                            return (
                                <li key={o.value}>
                                    <button type="button" className="ui-menu-item" role={single ? "option" : "checkbox"}
                                        aria-selected={single ? on : undefined} aria-checked={single ? undefined : on} onClick={() => toggle(o.value)}>
                                        <span className={`ui-menu-check${on ? " on" : ""}${single ? " radio" : ""}`} aria-hidden>{on && <Check size={12} />}</span>
                                        <span className="ui-menu-label">{o.label}</span>
                                        {o.count != null && <span className="ui-menu-count">{o.count}</span>}
                                    </button>
                                </li>
                            );
                        })}
                    </ul>
                    {!single && selected.length > 0 && (
                        <button type="button" className="ui-menu-clear" onClick={() => onChange([])}><span className="ui-label">{t("Clear")}</span></button>
                    )}
                </Sheet>
            )}
        </>
    );
}

export default FilterMenu;
