import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type RefObject } from "react";
import { Clock, Timer, type Icon } from "../icons/index.tsx";
import { useField } from "./Field.tsx";
import Sheet from "./Sheet.tsx";
import Button from "./Button.tsx";
import { nativeDatePicker } from "./pickers.ts";
import { t } from "../../i18n/index.ts";
import "./ui.css";

const two = (n: number) => String(n).padStart(2, "0");
const minutesOf = (time: string) => /^\d{2}:\d{2}/.test(time) ? Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5)) : null;
const clock = (minutes: number) => `${two(Math.floor(minutes / 60))}:${two(minutes % 60)}`;
const now = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };
const DAY_END = 23 * 60 + 59;

/** One wheel: scroll it, click a number, type it, or use the arrow keys. The one in the middle is picked. */
function Wheel({ label, count, value, onPick, show = two, onNext }: {
    label: string;
    /** It runs from 0 to count - 1. */
    count: number;
    value: number;
    onPick: (n: number) => void;
    show?: (n: number) => string;
    /** Two digits typed: on to the next wheel. */
    onNext?: () => void;
}) {
    const ref = useRef<HTMLDivElement>(null);
    const settled = useRef<number | undefined>(undefined);
    const typed = useRef({ text: "", at: 0 });
    const placed = useRef(false);

    // The picked number sits in the middle: at once when it opens, gliding after that.
    useLayoutEffect(() => {
        const el = ref.current;
        const row = (el?.firstElementChild as HTMLElement | null)?.offsetHeight;
        if (!el || !row || Math.round(el.scrollTop / row) === value) { placed.current ||= !!row; return; }
        const still = !placed.current || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        el.scrollTo({ top: value * row, behavior: still ? "instant" : "smooth" });
        placed.current = true;
    }, [value]);
    useEffect(() => () => window.clearTimeout(settled.current), []);

    function onScroll() {
        window.clearTimeout(settled.current);
        settled.current = window.setTimeout(() => {
            const el = ref.current;
            const row = (el?.firstElementChild as HTMLElement | null)?.offsetHeight;
            if (!el || !row) return;
            const at = Math.min(count - 1, Math.max(0, Math.round(el.scrollTop / row)));
            if (at !== value) onPick(at);
        }, 120);
    }

    function onKey(e: KeyboardEvent) {
        const to = (n: number) => { e.preventDefault(); onPick((n + count) % count); };
        if (e.key === "ArrowDown") to(value + 1);
        else if (e.key === "ArrowUp") to(value - 1);
        else if (e.key === "PageDown") to(Math.min(count - 1, value + 5));
        else if (e.key === "PageUp") to(Math.max(0, value - 5));
        else if (e.key === "Home") to(0);
        else if (e.key === "End") to(count - 1);
        else if (/^\d$/.test(e.key)) {
            const text = Date.now() - typed.current.at < 1200 && typed.current.text.length < 2 ? typed.current.text + e.key : e.key;
            typed.current = { text, at: Date.now() };
            if (Number(text) < count) to(Number(text));
            if (text.length === 2 || Number(text) * 10 >= count) { typed.current = { text: "", at: 0 }; onNext?.(); }
        }
    }

    return (
        <div ref={ref} className="ui-wheel" role="spinbutton" tabIndex={0} aria-label={label} aria-valuenow={value} aria-valuetext={show(value)}
            aria-valuemin={0} aria-valuemax={count - 1} onScroll={onScroll} onKeyDown={onKey}>
            {Array.from({ length: count }, (_, i) => (
                <span key={i} aria-hidden className={i === value ? "picked" : undefined} onClick={() => onPick(i)}>{show(i)}</span>
            ))}
        </div>
    );
}

interface Wheels {
    /** In minutes; null when nothing is picked yet, and the wheels stand at `start`. */
    value: number | null;
    start: number;
    min?: number;
    max: number;
    /** How long, not a time of day: hours read 0, 1, 2 and there's no Now. */
    length?: boolean;
    onPick: (minutes: number) => void;
    onClear?: () => void;
}

/** Hours and minutes to pick from, in the kit's popup (a bottom sheet on a narrow screen). Every pick counts at once; Done closes it. */
function TimeSheet({ anchor, title, value, start, min = 0, max, length, onPick, onClear, onClose }: Wheels & {
    anchor: RefObject<HTMLElement | null>;
    title: string;
    onClose: () => void;
}) {
    const wheels = useRef<HTMLDivElement>(null);
    const at = value ?? start;
    const pick = (h: number, m: number) => onPick(Math.min(max, Math.max(min, h * 60 + m)));
    const wheel = (i: number) => wheels.current?.querySelectorAll<HTMLElement>(".ui-wheel")[i];
    // A frame later, as in the calendar: the popover is hidden until it's placed.
    useEffect(() => {
        const frame = requestAnimationFrame(() => wheels.current?.querySelector<HTMLElement>(".ui-wheel")?.focus({ preventScroll: true }));
        return () => cancelAnimationFrame(frame);
    }, []);
    const done = () => { if (value == null) onPick(at); onClose(); };
    return (
        <Sheet title={title} anchor={anchor} onClose={onClose} width={13} menu>
            <div ref={wheels} className="ui-time" onKeyDown={e => {
                if (e.key === "Enter") { e.preventDefault(); done(); }
                else if (e.key === "ArrowRight") wheel(1)?.focus();
                else if (e.key === "ArrowLeft") wheel(0)?.focus();
            }}>
                <span className="ui-time-head" aria-hidden>{t("Hours")}</span>
                <span className="ui-time-head" aria-hidden>{t("Minutes")}</span>
                <Wheel label={t("Hours")} count={Math.floor(max / 60) + 1} value={Math.floor(at / 60)} show={length ? String : two}
                    onPick={h => pick(h, at % 60)} onNext={() => wheel(1)?.focus()} />
                <Wheel label={t("Minutes")} count={60} value={at % 60} onPick={m => pick(Math.floor(at / 60), m)} />
            </div>
            <div className="ui-cal-foot">
                {onClear && value != null ? <button type="button" className="ui-cal-link" onClick={() => { onClear(); onClose(); }}><span className="ui-label">{t("Clear")}</span></button>
                    : !length ? <button type="button" className="ui-cal-link" onClick={() => onPick(now())}><span className="ui-label">{t("Now")}</span></button> : <span />}
                <Button variant="primary" size="sm" onClick={done}>{t("Done")}</Button>
            </div>
        </Sheet>
    );
}

interface PickerProps {
    /** It can't be left empty (no Clear). */
    required?: boolean;
    disabled?: boolean;
    /** No box of its own: styled by what's around it (the log's pills). */
    bare?: boolean;
    placeholder?: string;
    className?: string;
    id?: string;
    "aria-label"?: string;
}

function PickerButton({ icon: Glyph, text, bare, placeholder, className, id, disabled, label, wheels }: PickerProps & {
    icon: Icon;
    text: string | null;
    /** The popup's title when the field has no name of its own. */
    label: string;
    wheels: Wheels;
}) {
    const field = useField();
    const [open, setOpen] = useState(false);
    const button = useRef<HTMLButtonElement>(null);
    return (
        <>
            <button ref={button} type="button" id={id ?? field?.id} disabled={disabled}
                className={[bare ? "" : "ui-input", className, "ui-date-drawn"].filter(Boolean).join(" ")}
                role="combobox" aria-haspopup="dialog" aria-expanded={open} aria-label={field ? undefined : label}
                aria-describedby={field?.describedBy} aria-invalid={field?.invalid || undefined} onClick={() => setOpen(o => !o)}>
                <Glyph className="ui-date-icon" aria-hidden />
                <span className={text ? "ui-date-value" : "ui-date-value empty"}>{text ?? placeholder}</span>
            </button>
            {open && <TimeSheet {...wheels} anchor={button} title={field?.name ?? label} onClose={() => { setOpen(false); button.current?.focus(); }} />}
        </>
    );
}

/**
 * Every time of day in Bloom: the box matches `DatePicker`, and wheels for hours and minutes open under it.
 * On a touch screen it's the native time input (the phone's wheel). `value` is HH:mm or "".
 */
export default function TimePicker({ value, onChange, ...props }: PickerProps & { value: string; onChange: (time: string) => void }) {
    const field = useField();
    const [native] = useState(nativeDatePicker);
    const label = props["aria-label"] ?? t("Pick a time");
    if (native) {
        return (
            <input type="time" id={props.id ?? field?.id} className={[props.bare ? "" : "ui-input", props.className].filter(Boolean).join(" ")} value={value}
                required={props.required} disabled={props.disabled} aria-label={props["aria-label"]} aria-describedby={field?.describedBy}
                aria-invalid={field?.invalid || undefined} onChange={e => { if (e.target.value || !props.required) onChange(e.target.value); }} />
        );
    }
    const at = minutesOf(value);
    return (
        <PickerButton placeholder={t("Pick a time")} {...props} icon={Clock} text={at == null ? null : clock(at)} label={label}
            wheels={{ value: at, start: now(), max: DAY_END, onPick: m => onChange(clock(m)), onClear: props.required ? undefined : () => onChange("") }} />
    );
}

/**
 * How long something took or will take, in minutes: the same wheels, on phones too (a clock's "1:45 am" isn't a length).
 */
export function LengthPicker({ value, onChange, min = 1, max = DAY_END, start = 60, format = m => `${Math.floor(m / 60)}:${two(m % 60)}`, ...props }: PickerProps & {
    value: number | null;
    onChange: (minutes: number | null) => void;
    min?: number;
    max?: number;
    /** Where the wheels stand while nothing is picked. */
    start?: number;
    format?: (minutes: number) => string;
}) {
    const label = props["aria-label"] ?? t("Length");
    return (
        <PickerButton placeholder={t("Length")} {...props} icon={Timer} text={value == null ? null : format(value)} label={label}
            wheels={{ value, start, min, max, length: true, onPick: onChange, onClear: props.required ? undefined : () => onChange(null) }} />
    );
}
