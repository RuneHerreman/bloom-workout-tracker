import { useRef, useState, type ReactNode } from "react";
import { CalendarDays, ChevronLeft, ChevronRight } from "../../../components/icons/index.tsx";
import Button from "../../../components/ui/Button.tsx";
import { DateSheet } from "../../../components/ui/DatePicker.tsx";
import { nativeDatePicker } from "../../../components/ui/pickers.ts";
import { shiftDate } from "../../food/timeline.ts";
import { bucketLabel } from "../range.ts";
import {t} from "../../../i18n/index.ts";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Which day the 1D view shows: the steps back and forward together on the left, the day in the middle (it opens a
 * calendar), and "Today" on the right when you're elsewhere. Nothing lies past today.
 */
/** `extra` sits next to "Today" (the chart's "Reset zoom"). */
function DayNav({ day, today, onDay, extra }: { day: string; today: string; onDay: (d: string) => void; extra?: ReactNode }) {
    const input = useRef<HTMLInputElement>(null);
    const pick = useRef<HTMLSpanElement>(null);
    // A phone's own date wheel; elsewhere Bloom's calendar under the day.
    const [calendarOpen, setCalendarOpen] = useState(false);
    const openPicker = () => {
        if (!nativeDatePicker()) { setCalendarOpen(o => !o); return; }
        const el = input.current;
        if (!el) return;
        try { el.showPicker(); } catch { el.focus(); }
    };
    return (
        <div className="metric-day">
            <span className="metric-day-steps">
                <Button variant="ghost" size="sm" iconOnly label={t("Previous day")} icon={<ChevronLeft size={18} aria-hidden />} onClick={() => onDay(shiftDate(day, -1))}></Button>
                <Button variant="ghost" size="sm" iconOnly label={t("Next day")} icon={<ChevronRight size={18} aria-hidden />} disabled={day >= today} onClick={() => onDay(shiftDate(day, 1))}></Button>
            </span>
            <span ref={pick} className="metric-day-pick">
                <Button variant="ghost" size="sm" icon={<CalendarDays size={16} aria-hidden />} onClick={openPicker} aria-live="polite">
                    {day === today ? t("Today") : bucketLabel(day, "Day")}
                </Button>
                <input ref={input} type="date" className="metric-day-input" value={day} max={today} tabIndex={-1} aria-hidden
                    onChange={e => { const v = e.target.value; if (DATE_RE.test(v) && v <= today) onDay(v); }} />
                {calendarOpen && (
                    <DateSheet anchor={pick} title={t("Pick a day")} value={day} max={today} onClose={() => setCalendarOpen(false)}
                        onPick={v => { if (DATE_RE.test(v) && v <= today) onDay(v); }} />
                )}
            </span>
            <span className="metric-day-end">
                {extra}
                {day < today && <Button variant="soft" size="sm" onClick={() => onDay(today)}>{t("Today")}</Button>}
            </span>
        </div>
    );
}

export default DayNav;
