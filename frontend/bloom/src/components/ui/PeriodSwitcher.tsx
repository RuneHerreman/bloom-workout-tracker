import { useRef, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { DateSheet } from "./DatePicker.tsx";
import { nativeDatePicker } from "./pickers.ts";
import "./ui.css";

interface PeriodSwitcherProps {
    /** What one step is ("week", "month", "year"): names the group and its buttons. */
    unit: string;
    /** The period on show ("December 2026"). */
    value: string;
    onPrevious: () => void;
    onNext: () => void;
    previousDisabled?: boolean;
    nextDisabled?: boolean;
    /** Jump to any date: the period becomes a button that opens the calendar. `date` is its first day, dates are yyyy-MM-dd. */
    jump?: { date: string; max?: string; onPick: (date: string) => void };
}

/** The period as a button: Bloom's calendar under it, or the phone's own date wheel. */
function JumpButton({ unit, value, jump }: { unit: string; value: string; jump: NonNullable<PeriodSwitcherProps["jump"]> }) {
    const button = useRef<HTMLButtonElement>(null);
    const input = useRef<HTMLInputElement>(null);
    const [open, setOpen] = useState(false);
    const pick = (date: string) => { if (date && (!jump.max || date <= jump.max)) jump.onPick(date); };
    function openPicker() {
        if (!nativeDatePicker()) { setOpen(o => !o); return; }
        try { input.current?.showPicker(); } catch { input.current?.focus(); }
    }
    return (
        <span className="ui-period-jump">
            <button ref={button} type="button" aria-haspopup="dialog" aria-expanded={open} title={`Pick a ${unit}`} onClick={openPicker}>
                <CalendarDays size={16} aria-hidden /><span aria-live="polite">{value}</span>
            </button>
            <input ref={input} type="date" value={jump.date} max={jump.max} tabIndex={-1} aria-hidden onChange={e => pick(e.target.value)} />
            {open && (
                <DateSheet anchor={button} title={`Pick a ${unit}`} value={jump.date} max={jump.max} week={unit === "week"} onPick={pick}
                    onClose={() => { setOpen(false); button.current?.focus(); }} />
            )}
        </span>
    );
}

/** Step back and forward through weeks, months or years, with the current one between the arrows. Goes in the page header. */
function PeriodSwitcher({ unit, value, onPrevious, onNext, previousDisabled, nextDisabled, jump }: PeriodSwitcherProps) {
    return (
        <div className="ui-period" role="group" aria-label={`Choose ${unit}`}>
            <button type="button" onClick={onPrevious} disabled={previousDisabled} aria-label={`Previous ${unit}`}><ChevronLeft size={18} aria-hidden /></button>
            {jump ? <JumpButton unit={unit} value={value} jump={jump} /> : <span aria-live="polite">{value}</span>}
            <button type="button" onClick={onNext} disabled={nextDisabled} aria-label={`Next ${unit}`}><ChevronRight size={18} aria-hidden /></button>
        </div>
    );
}

export default PeriodSwitcher;
