import { ChevronLeft, ChevronRight } from "lucide-react";
import Button from "../../../components/ui/Button.tsx";
import { shiftDate } from "../../food/timeline.ts";
import { bucketLabel } from "../range.ts";

/** Which day the 1D view shows, with a step back and forward; nothing lies past today. */
function DayNav({ day, today, onDay }: { day: string; today: string; onDay: (d: string) => void }) {
    return (
        <div className="metric-day">
            <Button variant="ghost" size="sm" iconOnly label="Previous day" icon={<ChevronLeft size={18} aria-hidden />} onClick={() => onDay(shiftDate(day, -1))}></Button>
            <span className="metric-day-label" aria-live="polite">{bucketLabel(day, "Day")}</span>
            <Button variant="ghost" size="sm" iconOnly label="Next day" icon={<ChevronRight size={18} aria-hidden />} disabled={day >= today} onClick={() => onDay(shiftDate(day, 1))}></Button>
        </div>
    );
}

export default DayNav;
