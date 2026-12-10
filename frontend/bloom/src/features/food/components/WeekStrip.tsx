import { useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { FoodDaySummaryData } from "../types.ts";
import { fill, formatKcal } from "../foodMath.ts";
import { atTime, latestFoodDate, shiftDate } from "../timeline.ts";

interface WeekStripProps {
    /** The Monday of the week shown. */
    monday: string;
    date: string;
    today: string;
    /** Null while loading: the days show without rings. */
    days: FoodDaySummaryData[] | null;
    onSelect: (date: string) => void;
    onWeek: (monday: string) => void;
}

/** MacroFactor's day: a capsule ring around the date and the day's letter, drawn from the top centre. */
const CAPSULE = "M14 1.5 A12.5 12.5 0 0 1 26.5 14 V24 A12.5 12.5 0 0 1 14 36.5 A12.5 12.5 0 0 1 1.5 24 V14 A12.5 12.5 0 0 1 14 1.5 Z";

/** A ring per day: how much of that day's calorie target was eaten. Tapping a day opens it. */
function WeekStrip({ monday, date, today, days, onSelect, onWeek }: WeekStripProps) {
    const dates = Array.from({ length: 7 }, (_, i) => shiftDate(monday, i));
    // Days ahead are open too, to plan meals.
    const last = latestFoodDate(today);
    const canNext = shiftDate(monday, 7) <= last;
    // MacroFactor's strip is a carousel: swipe (or drag) for the week before or after. Wider screens keep arrows too.
    const start = useRef<{ x: number; y: number } | null>(null);
    const swiped = useRef(false);
    const [from, setFrom] = useState<"left" | "right" | null>(null);
    function go(step: -1 | 1) {
        if (step === 1 && !canNext) return;
        setFrom(step === 1 ? "right" : "left");
        onWeek(shiftDate(monday, 7 * step));
    }
    const range = `${fmt(dates[0], { day: "numeric", month: "short" })} to ${fmt(dates[6], { day: "numeric", month: "short" })}`;

    return (
        <nav className="food-week" aria-label={`Week of ${range}`}>
            <button type="button" className="food-icon-btn food-week-arrow" aria-label="Previous week" onClick={() => go(-1)}>
                <ChevronLeft size={16} />
            </button>
            <ol key={monday} className={`food-week-days${from ? ` from-${from}` : ""}`}
                onPointerDown={e => { start.current = { x: e.clientX, y: e.clientY }; }}
                onPointerCancel={() => { start.current = null; }}
                onPointerUp={e => {
                    const s0 = start.current; start.current = null;
                    if (!s0) return;
                    const dx = e.clientX - s0.x, dy = e.clientY - s0.y;
                    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.5) { swiped.current = true; window.setTimeout(() => { swiped.current = false; }, 0); go(dx < 0 ? 1 : -1); }
                }}
                // A swipe that ends on a day doesn't also pick that day.
                onClickCapture={e => { if (swiped.current) { swiped.current = false; e.stopPropagation(); e.preventDefault(); } }}>
                {dates.map(d => {
                    const summary = days?.find(s => s.date === d) ?? null;
                    const outOfRange = d > last;
                    const share = summary?.targets ? fill(summary.totals.kcal, summary.targets.kcal) : summary?.entries ? 1 : 0;
                    const at = atTime(d, 12);
                    const label = `${fmt(d, { weekday: "long", day: "numeric", month: "long" })}${summary
                        ? `: ${formatKcal(summary.totals.kcal)}${summary.targets ? ` of ${formatKcal(summary.targets.kcal)}` : ""} kcal`
                        : ""}`;
                    return (
                        <li key={d}>
                            <button type="button" className={`food-week-day${d === date ? " is-selected" : ""}${d === today ? " is-today" : ""}`}
                                aria-current={d === date ? "date" : undefined} disabled={outOfRange} onClick={() => onSelect(d)}>
                                <span className="sr-only">{label}</span>
                                <span className="food-week-ring" aria-hidden>
                                    <svg viewBox="0 0 28 38" aria-hidden>
                                        <path className="food-week-track" d={CAPSULE} />
                                        {share > 0 && (
                                            <path className={`food-week-fill${summary?.targets ? "" : " no-target"}`} d={CAPSULE} pathLength={100}
                                                strokeDasharray={`${100 * share} 100`} />
                                        )}
                                    </svg>
                                    <span className="food-week-num">{at.getDate()}</span>
                                    <span className="food-week-name">{at.toLocaleDateString("en-GB", { weekday: "short" }).slice(0, 2)}</span>
                                </span>
                            </button>
                        </li>
                    );
                })}
            </ol>
            <button type="button" className="food-icon-btn food-week-arrow" aria-label="Next week" disabled={!canNext}
                onClick={() => go(1)}>
                <ChevronRight size={16} />
            </button>
        </nav>
    );
}

function fmt(date: string, options: Intl.DateTimeFormatOptions) {
    return atTime(date, 12).toLocaleDateString("en-GB", options);
}

export default WeekStrip;
