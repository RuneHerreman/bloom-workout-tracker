import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { TrendingUp, Upload } from "lucide-react";
import type { ExpenditureData, FoodDayStatus, NutritionTargetsData } from "../types.ts";
import ExpenditureLine from "./ExpenditureLine.tsx";

interface DayDetailsProps {
    targets: NutritionTargetsData | null;
    status: FoodDayStatus;
    statusBusy: boolean;
    onStatus: (status: FoodDayStatus) => void;
    onEditTargets: () => void;
    /** Null while loading or when the estimate is switched off. */
    expenditure: ExpenditureData | null;
    /** The weekly check-in (#111), when it's on and this is today. */
    checkIn?: ReactNode;
}

/** Around the day's log: expenditure, the weekly check-in, whether the day is complete, targets and importing. */
function DayDetails({ targets, status, statusBusy, onStatus, onEditTargets, expenditure, checkIn }: DayDetailsProps) {
    return (
        <section className="panel food-details" aria-label="About this day">
            {expenditure && <ExpenditureLine expenditure={expenditure} />}
            {checkIn}
            <div className="food-details-foot">
                <label className="food-check">
                    <input type="checkbox" checked={status === "Incomplete"} disabled={statusBusy}
                        onChange={e => onStatus(e.target.checked ? "Incomplete" : "Complete")} />
                    <span>Not everything is logged</span>
                </label>
                {/* Without targets the day total above offers "Set targets"; one place is enough. */}
                {targets && <button type="button" className="food-text-btn food-action-btn" onClick={onEditTargets}>Edit targets</button>}
            </div>
            <div className="food-details-links">
                <Link to="/insights/calories" className="food-import-link"><TrendingUp size={14} aria-hidden /> Nutrition graphs</Link>
                <Link to="/import?from=macrofactor" className="food-import-link"><Upload size={14} aria-hidden /> Import from MacroFactor</Link>
            </div>
        </section>
    );
}

export default DayDetails;
