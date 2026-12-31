import { forwardRef, useEffect, useImperativeHandle, useRef, useState, type KeyboardEvent, type RefObject } from "react";
import { CalendarDays, ChevronLeft, ChevronRight } from "../icons/index.tsx";
import { useField } from "./Field.tsx";
import Sheet from "./Sheet.tsx";
import { formatDate, nativeDatePicker } from "./pickers.ts";
import "./ui.css";
import { locale } from "../../i18n/index.ts";
import {t} from "../../i18n/index.ts";

// Dates are local yyyy-MM-dd strings, like the native date input's value; weeks start on Monday.
const pad = (n: number) => String(n).padStart(2, "0");
const iso = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`;
const parts = (s: string) => { const [y, m, d] = s.split("-").map(Number); return { y, m: m - 1, d }; };
const valid = (s: string | null | undefined): s is string => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s);
const todayIso = () => { const entry = new Date(); return iso(entry.getFullYear(), entry.getMonth(), entry.getDate()); };
const daysIn = (y: number, m: number) => new Date(y, m + 1, 0).getDate();
/** The same day `by` days (or months) later, clamped to the month's length. */
const addDays = (s: string, by: number) => { const { y, m, d } = parts(s); const entry = new Date(y, m, d + by); return iso(entry.getFullYear(), entry.getMonth(), entry.getDate()); };
const addMonths = (s: string, by: number) => { const { y, m, d } = parts(s); const entry = new Date(y, m + by, 1); return iso(entry.getFullYear(), entry.getMonth(), Math.min(d, daysIn(entry.getFullYear(), entry.getMonth()))); };

const MONTHS = Array.from({ length: 12 }, (_, i) => new Date(2000, i, 1).toLocaleDateString(locale(), { month: "short" }));
const WEEKDAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];

interface CalendarProps {
    value: string | null;
    onPick: (date: string) => void;
    min?: string;
    max?: string;
    /** A day stands for its week: the seven days from `value` (a Monday) are shown as picked. */
    week?: boolean;
    /** A date of birth: without one yet it starts at the years, a generation back, and doesn't offer today. */
    birth?: boolean;
}

/**
 * A month of days to pick from, with the month and year a click away (the heading zooms out to months, then years).
 * Keyboard: arrows move a day or a week, PageUp/PageDown a month (with Shift a year), Home/End the week, Enter picks.
 */
export function Calendar({ value, onPick, min, max, week, birth }: CalendarProps) {
    const today = todayIso();
    const unborn = !!birth && !valid(value);
    const start = valid(value) ? value : unborn ? addMonths(today, -30 * 12) : valid(max) && today > max ? max : valid(min) && today < min ? min : today;
    const [focus, setFocus] = useState(start);
    const [view, setView] = useState<"days" | "months" | "years">(unborn ? "years" : "days");
    const grid = useRef<HTMLDivElement>(null);
    const { y, m } = parts(focus);
    // The week under the pointer, by its Monday: it lights up whole, as a click picks all of it.
    const [hovered, setHovered] = useState<string | null>(null);
    const mondayOf = (s: string) => { const { y, m, d } = parts(s); return addDays(s, -((new Date(y, m, d).getDay() + 6) % 7)); };
    const picked = (s: string) => s === value || (!!week && valid(value) && s > value && s <= addDays(value, 6));
    const out = (s: string) => (valid(min) && s < min) || (valid(max) && s > max);

    // The focused day takes the keyboard focus whenever it moves (and when the calendar opens).
    // (A frame later: on opening, the popover is still hidden until it's placed, and a hidden button can't take focus.)
    useEffect(() => {
        if (view !== "days") return;
        const frame = requestAnimationFrame(() =>
            grid.current?.querySelector<HTMLButtonElement>(`[data-date="${focus}"]`)?.focus({ preventScroll: true }));
        return () => cancelAnimationFrame(frame);
    }, [focus, view]);

    function move(to: string) {
        if (valid(min) && to < min) to = min;
        if (valid(max) && to > max) to = max;
        setFocus(to);
    }
    function onKey(e: KeyboardEvent) {
        const keys: Record<string, () => string> = {
            ArrowLeft: () => addDays(focus, -1), ArrowRight: () => addDays(focus, 1),
            ArrowUp: () => addDays(focus, -7), ArrowDown: () => addDays(focus, 7),
            PageUp: () => addMonths(focus, e.shiftKey ? -12 : -1), PageDown: () => addMonths(focus, e.shiftKey ? 12 : 1),
            Home: () => addDays(focus, -((new Date(y, m, parts(focus).d).getDay() + 6) % 7)),
            End: () => addDays(focus, 6 - ((new Date(y, m, parts(focus).d).getDay() + 6) % 7)),
        };
        if (keys[e.key]) { e.preventDefault(); move(keys[e.key]()); }
    }

    const first = (new Date(y, m, 1).getDay() + 6) % 7;
    const cells = [...Array.from({ length: first }, () => null), ...Array.from({ length: daysIn(y, m) }, (_, i) => iso(y, m, i + 1))];
    const yearsFrom = Math.floor(y / 12) * 12;
    const heading = view === "days" ? `${new Date(y, m, 1).toLocaleDateString(locale(), { month: "long" })} ${y}`
        : view === "months" ? String(y) : `${yearsFrom} – ${yearsFrom + 11}`;
    const shift = (dir: -1 | 1) => move(view === "days" ? addMonths(focus, dir) : view === "months" ? addMonths(focus, 12 * dir) : addMonths(focus, 144 * dir));
    const stepLabel = (dir: -1 | 1) => view === "days" ? (dir < 0 ? t("Previous month") : t("Next month"))
        : view === "months" ? (dir < 0 ? t("Previous year") : t("Next year"))
        : (dir < 0 ? t("Previous years") : t("Next years"));

    return (
        <div className="ui-cal">
            <div className="ui-cal-head">
                <button type="button" className="ui-cal-title" aria-live="polite" disabled={view === "years"}
                    onClick={() => setView(view === "days" ? "months" : "years")}><span className="ui-label">{heading}</span></button>
                <span className="ui-cal-steps">
                    <button type="button" className="ui-cal-step" aria-label={stepLabel(-1)} onClick={() => shift(-1)}><ChevronLeft aria-hidden /></button>
                    <button type="button" className="ui-cal-step" aria-label={stepLabel(1)} onClick={() => shift(1)}><ChevronRight aria-hidden /></button>
                </span>
            </div>
            {view === "days" && (
                <div ref={grid} className={`ui-cal-days${week ? " week" : ""}`} role="grid" aria-label={heading} onKeyDown={onKey}
                    onMouseLeave={week ? () => setHovered(null) : undefined}>
                    {WEEKDAYS.map(w => <span key={w} className="ui-cal-weekday" aria-hidden>{w}</span>)}
                    {cells.map((c, i) => c == null ? <span key={`e${i}`} aria-hidden /> : (
                        <button key={c} type="button" data-date={c} tabIndex={c === focus ? 0 : -1} disabled={out(c)}
                            className={`ui-cal-day${picked(c) ? " picked" : ""}${week && !out(c) && hovered === mondayOf(c) ? " hovered" : ""}${c === today ? " is-today" : ""}`}
                            aria-pressed={picked(c)} aria-label={formatDate(c)} onClick={() => onPick(c)} onFocus={() => setFocus(c)}
                            onMouseEnter={week ? () => setHovered(mondayOf(c)) : undefined}>
                            <span className="ui-label">{parts(c).d}</span>
                        </button>
                    ))}
                </div>
            )}
            {view === "months" && (
                <div className="ui-cal-grid">
                    {MONTHS.map((name, i) => {
                        const off = (valid(min) && iso(y, i, daysIn(y, i)) < min) || (valid(max) && iso(y, i, 1) > max);
                        return (
                            <button key={name} type="button" className={`ui-cal-cell${i === m ? " picked" : ""}`} disabled={!!off}
                                onClick={() => { move(iso(y, i, Math.min(parts(focus).d, daysIn(y, i)))); setView("days"); }}><span className="ui-label">{name}</span></button>
                        );
                    })}
                </div>
            )}
            {view === "years" && (
                <div className="ui-cal-grid">
                    {Array.from({ length: 12 }, (_, i) => yearsFrom + i).map(year => {
                        const off = (valid(min) && `${year}-12-31` < min) || (valid(max) && `${year}-01-01` > max);
                        return (
                            <button key={year} type="button" className={`ui-cal-cell${year === y && !unborn ? " picked" : ""}`} disabled={!!off}
                                onClick={() => { move(addMonths(focus, (year - y) * 12)); setView("months"); }}><span className="ui-label">{year}</span></button>
                        );
                    })}
                </div>
            )}
        </div>
    );
}

/** The calendar in the kit's popup (a bottom sheet on a narrow screen), hanging from `anchor`. With Today and, when it may be empty, Clear. */
export function DateSheet({ anchor, title, value, onPick, onClose, min, max, week, birth, clearable, clearLabel }: CalendarProps & {
    anchor: RefObject<HTMLElement | null>;
    title: string;
    onClose: () => void;
    /** Offer Clear (the field may be empty). */
    clearable?: boolean;
    /** What Clear is called when no date means something ("Still sick"). */
    clearLabel?: string;
}) {
    const today = todayIso();
    const todayOk = !birth && !(valid(min) && today < min) && !(valid(max) && today > max);
    return (
        <Sheet title={title} anchor={anchor} onClose={onClose} width={17.5} menu>
            <Calendar value={value} min={min} max={max} week={week} birth={birth} onPick={d => { onPick(d); onClose(); }} />
            <div className="ui-cal-foot">
                {clearable && value ? <button type="button" className="ui-cal-link" onClick={() => { onPick(""); onClose(); }}><span className="ui-label">{clearLabel ?? t("Clear")}</span></button> : <span />}
                {todayOk && <button type="button" className="ui-cal-link" onClick={() => { onPick(today); onClose(); }}><span className="ui-label">{t("Today")}</span></button>}
            </div>
        </Sheet>
    );
}

interface DatePickerProps {
    value: string;
    onChange: (date: string) => void;
    min?: string;
    max?: string;
    /** It can't be left empty (no Clear). */
    required?: boolean;
    /** It's a date of birth. */
    birth?: boolean;
    disabled?: boolean;
    size?: "sm";
    /** No box of its own: a date styled by what's around it (the log's inline date). */
    bare?: boolean;
    placeholder?: string;
    className?: string;
    id?: string;
    "aria-label"?: string;
    "aria-labelledby"?: string;
}

/**
 * Every date field in Bloom: the box matches `Input`, the picked date reads "12 Dec 2026", and a calendar opens under it.
 * On a touch screen it's the native date input (the phone's wheel). `value` is yyyy-MM-dd or "".
 */
const DatePicker = forwardRef<HTMLButtonElement | HTMLInputElement, DatePickerProps>(function DatePicker(
    { value, onChange, min, max, required, birth, disabled, size, bare, placeholder = t("Pick a date"), className, id, ...aria }, ref) {
    const field = useField();
    const [native] = useState(nativeDatePicker);
    const [open, setOpen] = useState(false);
    const button = useRef<HTMLButtonElement>(null);
    const input = useRef<HTMLInputElement>(null);
    useImperativeHandle(ref, () => (native ? input.current : button.current) as HTMLButtonElement);
    const cls = (bare ? [className] : ["ui-input", size === "sm" && "sm", className]).filter(Boolean).join(" ");

    if (native) {
        return (
            <input ref={input} type="date" id={id ?? field?.id} className={cls} value={value} min={min} max={max} required={required}
                disabled={disabled} aria-describedby={field?.describedBy} aria-invalid={field?.invalid || undefined} {...aria}
                onChange={e => onChange(e.target.value)} />
        );
    }
    const label = aria["aria-label"] ?? t("Pick a date");
    return (
        <>
            <button ref={button} type="button" id={id ?? field?.id} className={`${cls} ui-date-drawn`} disabled={disabled}
                // A combobox opening a dialog (WAI-ARIA APG date picker): the label names it, the date shown is its value.
                role="combobox" aria-haspopup="dialog" aria-expanded={open} aria-describedby={field?.describedBy} aria-invalid={field?.invalid || undefined}
                {...aria} onClick={() => setOpen(o => !o)}>
                <CalendarDays className="ui-date-icon" aria-hidden />
                <span className={valid(value) ? "ui-date-value" : "ui-date-value empty"}>{valid(value) ? formatDate(value) : placeholder}</span>
            </button>
            {open && (
                <DateSheet anchor={button} title={label} value={valid(value) ? value : null} min={min} max={max} birth={birth} clearable={!required}
                    onPick={d => { if (d !== value) onChange(d); }} onClose={() => { setOpen(false); button.current?.focus(); }} />
            )}
        </>
    );
});

export default DatePicker;
