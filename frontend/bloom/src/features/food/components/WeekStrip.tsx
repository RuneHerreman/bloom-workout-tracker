import { ChevronLeft, ChevronRight } from "lucide-react";
import type { FoodDaySummaryData } from "../types.ts";
import { fill, formatKcal } from "../foodMath.ts";
import { atTime, shiftDate } from "../timeline.ts";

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

const R = 19;
const C = 2 * Math.PI * R;

/** A ring per day: how much of that day's calorie target was eaten. Tapping a day opens it. */
function WeekStrip({ monday, date, today, days, onSelect, onWeek }: WeekStripProps) {
    const dates = Array.from({ length: 7 }, (_, i) => shiftDate(monday, i));
    const range = `${fmt(dates[0], { day: "numeric", month: "short" })} to ${fmt(dates[6], { day: "numeric", month: "short" })}`;

    return (
        <nav className="food-week" aria-label={`Week of ${range}`}>
            <button type="button" className="food-icon-btn food-week-arrow" aria-label="Previous week" onClick={() => onWeek(shiftDate(monday, -7))}>
                <ChevronLeft size={16} />
            </button>
            <ol className="food-week-days">
                {dates.map(d => {
                    const summary = days?.find(s => s.date === d) ?? null;
                    const future = d > today;
                    const share = summary?.targets ? fill(summary.totals.kcal, summary.targets.kcal) : summary?.entries ? 1 : 0;
                    const at = atTime(d, 12);
                    const label = `${fmt(d, { weekday: "long", day: "numeric", month: "long" })}${summary && !future
                        ? `: ${formatKcal(summary.totals.kcal)}${summary.targets ? ` of ${formatKcal(summary.targets.kcal)}` : ""} kcal`
                        : ""}`;
                    return (
                        <li key={d}>
                            <button type="button" className={`food-week-day${d === date ? " is-selected" : ""}${d === today ? " is-today" : ""}`}
                                aria-current={d === date ? "date" : undefined} disabled={future} onClick={() => onSelect(d)}>
                                <span className="sr-only">{label}</span>
                                <span className="food-week-ring" aria-hidden>
                                    <svg viewBox="0 0 44 44" aria-hidden>
                                        <circle className="food-week-track" cx="22" cy="22" r={R} />
                                        {share > 0 && (
                                            <circle className={`food-week-fill${summary?.targets ? "" : " no-target"}`} cx="22" cy="22" r={R}
                                                strokeDasharray={`${C * share} ${C}`} transform="rotate(-90 22 22)" />
                                        )}
                                    </svg>
                                    <span className="food-week-num">{at.getDate()}</span>
                                </span>
                                <span className="food-week-name" aria-hidden>{at.toLocaleDateString("en-GB", { weekday: "short" }).slice(0, 2)}</span>
                            </button>
                        </li>
                    );
                })}
            </ol>
            <button type="button" className="food-icon-btn food-week-arrow" aria-label="Next week" disabled={shiftDate(monday, 7) > today}
                onClick={() => onWeek(shiftDate(monday, 7))}>
                <ChevronRight size={16} />
            </button>
        </nav>
    );
}

function fmt(date: string, options: Intl.DateTimeFormatOptions) {
    return atTime(date, 12).toLocaleDateString("en-GB", options);
}

export default WeekStrip;
