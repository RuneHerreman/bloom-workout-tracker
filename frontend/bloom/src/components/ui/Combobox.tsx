import { useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Check, ChevronDown, Search } from "../icons/index.tsx";
import { useField } from "./Field.tsx";
import "./ui.css";
import {t} from "../../i18n/index.ts";

export interface ComboOption { value: string; label: string; /** A heading the option sits under ("You log these"). */ group?: string }

interface ComboboxProps {
    options: readonly ComboOption[];
    /** The picked option's value; "" is none. */
    value: string;
    onChange: (value: string) => void;
    /** Shown in the closed box when nothing is picked. */
    placeholder?: string;
    /** An option for "none" at the top of the list ("All cardio"), with value "". */
    noneLabel?: string;
}

/**
 * A searchable pick from a long list (an exercise): type to narrow it, arrows and Enter to choose, Escape to close.
 * The list opens in the flow under the box, so a dialog that scrolls never clips it. Inside a `Field` it takes the
 * field's label.
 */
function Combobox({ options, value, onChange, placeholder = "Search", noneLabel }: ComboboxProps) {
    const field = useField();
    const listId = useId();
    const inputRef = useRef<HTMLInputElement>(null);
    const [open, setOpen] = useState(false);
    const [query, setQuery] = useState("");
    const [active, setActive] = useState(0);

    const picked = options.find(o => o.value === value);
    const shown = useMemo(() => {
        const q = query.trim().toLowerCase();
        const hits = q ? options.filter(o => o.label.toLowerCase().includes(q)) : options;
        return noneLabel && !q ? [{ value: "", label: noneLabel }, ...hits] : hits;
    }, [options, query, noneLabel]);

    function choose(o: ComboOption) {
        onChange(o.value);
        setOpen(false);
        setQuery("");
    }

    function onKey(e: KeyboardEvent<HTMLInputElement>) {
        if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); setActive(a => Math.min(a + 1, shown.length - 1)); }
        else if (e.key === "ArrowUp") { e.preventDefault(); setActive(a => Math.max(a - 1, 0)); }
        else if (e.key === "Enter" && open && shown[active]) { e.preventDefault(); choose(shown[active]); }
        else if (e.key === "Escape" && open) { e.preventDefault(); e.stopPropagation(); setOpen(false); setQuery(""); }
    }

    return (
        <div className={`ui-combo${open ? " open" : ""}`}
            onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) { setOpen(false); setQuery(""); } }}>
            <span className="ui-input-wrap">
                <span className="ui-input-icon" aria-hidden>{open ? <Search /> : null}</span>
                <input
                    ref={inputRef}
                    id={field?.id}
                    aria-describedby={field?.describedBy}
                    aria-invalid={field?.invalid || undefined}
                    className={`ui-input ui-combo-input${open ? " has-icon" : ""}`}
                    role="combobox"
                    aria-expanded={open}
                    aria-controls={listId}
                    aria-autocomplete="list"
                    aria-activedescendant={open && shown[active] ? `${listId}-${active}` : undefined}
                    autoComplete="off"
                    placeholder={open ? t("Search") : placeholder}
                    value={open ? query : picked?.label ?? (value === "" && noneLabel ? noneLabel : "")}
                    onFocus={() => { setOpen(true); setActive(Math.max(0, shown.findIndex(o => o.value === value))); }}
                    onClick={() => setOpen(true)}
                    onChange={e => { setQuery(e.target.value); setActive(0); setOpen(true); }}
                    onKeyDown={onKey}
                />
                <ChevronDown className="ui-combo-chevron" aria-hidden />
            </span>
            {open && (
                <ul id={listId} role="listbox" className="ui-combo-list" aria-label={t("Options")}>
                    {shown.length === 0 && <li className="ui-combo-empty">{t("No matches")}</li>}
                    {shown.map((o, i) => {
                        const heading = o.group && o.group !== shown[i - 1]?.group ? o.group : null;
                        return (
                            <li key={o.value || "none"} role="presentation">
                                {heading && <span className="ui-combo-group" aria-hidden>{heading}</span>}
                                <div id={`${listId}-${i}`} role="option" aria-selected={o.value === value}
                                    className={`ui-menu-item ui-combo-option${i === active ? " active" : ""}`}
                                    onMouseDown={e => e.preventDefault()}
                                    onMouseEnter={() => setActive(i)}
                                    onClick={() => choose(o)}>
                                    <span className="ui-menu-label">{o.label}</span>
                                    {o.value === value && <Check className="ui-combo-check" size={16} aria-hidden />}
                                </div>
                            </li>
                        );
                    })}
                </ul>
            )}
        </div>
    );
}

export default Combobox;
