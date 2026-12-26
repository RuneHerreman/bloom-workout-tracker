import { Children, forwardRef, isValidElement, useEffect, useId, useImperativeHandle, useRef, useState, type KeyboardEvent, type ReactNode, type SelectHTMLAttributes } from "react";
import { Check } from "../icons/index.tsx";
import { useField } from "./Field.tsx";
import Sheet from "./Sheet.tsx";
import { nativeListLooksRight } from "./pickers.ts";
import { rootScale } from "../../hooks/useRootScale.ts";
import "./ui.css";
import {t} from "../../i18n/index.ts";

export interface SelectOption<T extends string = string> { value: T; label: string; disabled?: boolean }

interface SelectProps<T extends string> extends Omit<SelectHTMLAttributes<HTMLSelectElement>, "size" | "onChange"> {
    options?: readonly SelectOption<T>[];
    onChange?: (value: T) => void;
    size?: "sm";
    /** Borderless, for a select inside a sentence or toolbar. */
    quiet?: boolean;
    /** Tight padding and a small chevron, for a quiet select in a table cell. */
    compact?: boolean;
    /** No box of its own: a select styled by the field around it (the amount field, a sort link). */
    bare?: boolean;
}

/** `<option>`s given as children (also inside fragments and arrays) as options. */
function optionsFrom(children: ReactNode): SelectOption[] {
    const out: SelectOption[] = [];
    Children.forEach(children, child => {
        if (!isValidElement<{ value?: string | number; children?: ReactNode; disabled?: boolean }>(child)) return;
        if (child.type === "option") {
            const label = Children.toArray(child.props.children).join("");
            out.push({ value: String(child.props.value ?? label), label, disabled: child.props.disabled });
        } else {
            out.push(...optionsFrom(child.props.children));
        }
    });
    return out;
}

/**
 * Every dropdown in Bloom: the closed box matches `Input`; the open list looks like every other menu (the popover surface,
 * a check on the current choice), natively where the browser allows it and drawn by Bloom where it doesn't. Keyboard:
 * arrows, Home/End, typing a letter, Enter, Escape, like a native select.
 */
const Select = forwardRef<HTMLSelectElement, SelectProps<string>>(function Select({ options, onChange, size, quiet, compact, bare, className, children, ...rest }, ref) {
    const field = useField();
    const cls = (bare ? [className] : ["ui-select", size === "sm" && "sm", quiet && "quiet", compact && "compact", className]).filter(Boolean).join(" ");
    const [native] = useState(nativeListLooksRight);
    if (native) {
        return (
            <select ref={ref} id={field?.id} aria-describedby={field?.describedBy} aria-invalid={field?.invalid || undefined}
                className={cls} onChange={e => onChange?.(e.target.value)} {...rest}>
                {options?.map(o => <option key={o.value} value={o.value} disabled={o.disabled}>{o.label}</option>)}
                {children}
            </select>
        );
    }
    return <DrawnSelect ref={ref} cls={cls} options={[...(options ?? []), ...optionsFrom(children)]} onChange={onChange} field={field} {...rest} />;
}) as <T extends string>(props: SelectProps<T> & { ref?: React.Ref<HTMLSelectElement> }) => React.ReactElement;

interface DrawnProps extends Omit<SelectHTMLAttributes<HTMLSelectElement>, "size" | "onChange"> {
    cls: string;
    options: SelectOption[];
    onChange?: (value: string) => void;
    field: ReturnType<typeof useField>;
}

const DrawnSelect = forwardRef<HTMLSelectElement, DrawnProps>(function DrawnSelect(
    { cls, options, onChange, field, value, defaultValue, disabled, "aria-label": ariaLabel, "aria-labelledby": labelledBy, id, title }, ref) {
    const button = useRef<HTMLButtonElement>(null);
    const listId = useId();
    // Callers only ever focus the select; the button stands in for it.
    useImperativeHandle(ref, () => button.current as unknown as HTMLSelectElement);
    const [own, setOwn] = useState(String(defaultValue ?? options[0]?.value ?? ""));
    const current = value != null ? String(value) : own;
    const [open, setOpen] = useState(false);
    // The list is at least as wide as the box, measured when it opens.
    const [width, setWidth] = useState(10);
    const toggle = () => { setWidth(Math.max(10, (button.current?.offsetWidth ?? 160) / 16 / rootScale())); setOpen(o => !o); };
    const picked = options.find(o => o.value === current);
    const enabled = options.filter(o => !o.disabled);

    function pick(v: string) {
        setOwn(v);
        if (v !== current) onChange?.(v);
    }
    function step(by: number) {
        const at = enabled.findIndex(o => o.value === current);
        const next = enabled[Math.min(enabled.length - 1, Math.max(0, (at < 0 ? -1 : at) + by))];
        if (next) pick(next.value);
    }
    // Like a native select: typing a letter picks the next option that starts with it, open or closed.
    const typed = useRef({ text: "", at: 0 });
    function typeAhead(key: string, from: string): string | null {
        const now = Date.now();
        typed.current = { text: now - typed.current.at < 700 ? typed.current.text + key.toLowerCase() : key.toLowerCase(), at: now };
        const start = enabled.findIndex(o => o.value === from);
        const order = [...enabled.slice(start + 1), ...enabled.slice(0, start + 1)];
        const text = typed.current.text;
        const hit = (text.length > 1 ? enabled : order).find(o => o.label.toLowerCase().startsWith(text))
            ?? order.find(o => o.label.toLowerCase().startsWith(key.toLowerCase()));
        return hit?.value ?? null;
    }

    function onKey(e: KeyboardEvent<HTMLButtonElement>) {
        if (e.key === "ArrowDown" && e.altKey) { e.preventDefault(); toggle(); }
        else if (e.key === "ArrowDown") { e.preventDefault(); step(1); }
        else if (e.key === "ArrowUp") { e.preventDefault(); step(-1); }
        else if (e.key === "Home") { e.preventDefault(); if (enabled[0]) pick(enabled[0].value); }
        else if (e.key === "End") { e.preventDefault(); if (enabled.at(-1)) pick(enabled.at(-1)!.value); }
        else if (e.key.length === 1 && e.key !== " " && !e.ctrlKey && !e.metaKey) {
            const hit = typeAhead(e.key, current);
            if (hit) pick(hit);
        }
    }

    const label = ariaLabel ?? options.find(o => o.value === current)?.label;
    return (
        <>
            <button ref={button} type="button" id={id ?? field?.id} className={`${cls} ui-select-drawn`} disabled={disabled} title={title}
                // A select-only combobox (WAI-ARIA APG): the label names it, the text shown is its value.
                role="combobox" aria-haspopup="listbox" aria-expanded={open} aria-controls={open ? listId : undefined} aria-label={ariaLabel} aria-labelledby={labelledBy}
                aria-describedby={field?.describedBy} aria-invalid={field?.invalid || undefined}
                onClick={toggle} onKeyDown={onKey}>
                <span className="ui-select-value">{picked?.label ?? ""}</span>
            </button>
            {open && (
                <Sheet title={label ?? t("Choose")} anchor={button} onClose={() => setOpen(false)} menu
                    width={width}>
                    <OptionList id={listId} options={options} current={current} label={label ?? t("Options")} typeAhead={typeAhead}
                        onPick={v => { pick(v); setOpen(false); button.current?.focus(); }} />
                </Sheet>
            )}
        </>
    );
});

function OptionList({ id, options, current, label, onPick, typeAhead }: {
    id: string; options: SelectOption[]; current: string; label: string;
    onPick: (v: string) => void; typeAhead: (key: string, from: string) => string | null;
}) {
    const list = useRef<HTMLUListElement>(null);
    const items = () => [...(list.current?.querySelectorAll<HTMLButtonElement>("button:not([disabled])") ?? [])];
    // Opens on the current choice, scrolled into view; the focus trap leaves focus where this put it.
    // A frame later: the popover is still hidden (unplaced) on its first render, and a hidden button can't take focus.
    useEffect(() => {
        const frame = requestAnimationFrame(() => {
            const all = items();
            const at = all.find(b => b.dataset.value === current) ?? all[0];
            at?.focus({ preventScroll: true });
            at?.scrollIntoView({ block: "nearest" });
        });
        return () => cancelAnimationFrame(frame);
    }, []); // eslint-disable-line react-hooks/exhaustive-deps

    function onKey(e: KeyboardEvent<HTMLUListElement>) {
        const all = items();
        const at = all.indexOf(document.activeElement as HTMLButtonElement);
        const go = (i: number) => { e.preventDefault(); all[Math.max(0, Math.min(all.length - 1, i))]?.focus(); };
        if (e.key === "ArrowDown") go(at + 1);
        else if (e.key === "ArrowUp") go(at - 1);
        else if (e.key === "Home" || e.key === "PageUp") go(0);
        else if (e.key === "End" || e.key === "PageDown") go(all.length - 1);
        else if (e.key === "Tab") { e.preventDefault(); if (at >= 0) onPick(all[at].dataset.value!); }
        else if (e.key.length === 1 && e.key !== " " && !e.ctrlKey && !e.metaKey) {
            const hit = typeAhead(e.key, all[at]?.dataset.value ?? current);
            const target = all.find(b => b.dataset.value === hit);
            if (target) { e.preventDefault(); target.focus(); }
        }
    }

    return (
        <ul ref={list} id={id} className="ui-menu-list ui-select-list" role="listbox" aria-label={label} onKeyDown={onKey}>
            {options.map(o => {
                const on = o.value === current;
                return (
                    <li key={o.value}>
                        <button type="button" className="ui-menu-item" role="option" aria-selected={on} disabled={o.disabled}
                            data-value={o.value} onClick={() => onPick(o.value)}>
                            <span className="ui-menu-label">{o.label}</span>
                            {on && <Check className="ui-select-check" size={16} aria-hidden />}
                        </button>
                    </li>
                );
            })}
        </ul>
    );
}

export default Select;
