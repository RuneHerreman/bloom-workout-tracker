import type { ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "../../../components/icons/index.tsx";
import Button from "../../../components/ui/Button.tsx";
import { shiftWindow, windowLabel, type RangeKey } from "../range.ts";
import {t} from "../../../i18n/index.ts";

/**
 * Which week, month, 3 months or year the chart shows, laid out like the 1D view's day stepper: back and forward on the
 * left, the dates in the middle, and "Today" on the right once you've gone back. Nothing lies past today.
 */
function PeriodNav({ range, from, to, today, onEnd, extra }: {
    range: RangeKey; from: string; to: string; today: string;
    /** Next to "Today": the chart's "Reset zoom". */
    extra?: ReactNode;
    /** The new window's last day; null = the window ending today. */
    onEnd: (end: string | null) => void;
}) {
    const go = (dir: -1 | 1) => {
        const next = shiftWindow(to, range, dir);
        onEnd(next >= today ? null : next);
    };
    return (
        <div className="metric-day">
            <span className="metric-day-steps">
                <Button variant="ghost" size="sm" iconOnly label={t("Previous period")} icon={<ChevronLeft size={18} aria-hidden />} onClick={() => go(-1)} />
                <Button variant="ghost" size="sm" iconOnly label={t("Next period")} icon={<ChevronRight size={18} aria-hidden />} disabled={to >= today} onClick={() => go(1)} />
            </span>
            <span className="metric-day-pick metric-period-label" aria-live="polite">{windowLabel(from, to)}</span>
            <span className="metric-day-end">
                {extra}
                {to < today && <Button variant="soft" size="sm" onClick={() => onEnd(null)}>{t("Today")}</Button>}
            </span>
        </div>
    );
}

export default PeriodNav;
