import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { ChevronRight } from "lucide-react";
import "../../../assets/css/tiles.css";

interface MetricCardProps {
    title: string;
    /** The period the chart covers: "Last 7 days", "Today". */
    period: string;
    /** A mini chart (Sparkline, MiniBars, DotGrid, TargetBar), in a box of fixed height so cards line up. */
    chart: ReactNode;
    value: ReactNode;
    /** Small after the value: "kg", "this week". */
    unit?: string;
    /** Shown instead of chart and value when there's nothing yet. */
    empty?: string;
    to: string;
    state?: unknown;
}

/**
 * The dashboard tile (MacroFactor's anatomy): title, period, a mini chart, a hairline, then one number and a
 * chevron. One number per tile, nothing else: the page behind the chevron has the rest.
 */
function MetricCard({ title, period, chart, value, unit, empty, to, state }: MetricCardProps) {
    return (
        <Link to={to} state={state} className="dash-card metric-card">
            <span className="metric-card-head">
                <span className="metric-card-title">{title}</span>
                <span className="metric-card-period">{period}</span>
            </span>
            <span className="metric-card-chart">{empty ? <span className="metric-card-empty">{empty}</span> : chart}</span>
            <span className="metric-card-foot">
                <span className="metric-card-value">
                    {empty ? "–" : value}{!empty && unit && <span className="metric-card-unit"> {unit}</span>}
                </span>
                <ChevronRight size={18} className="metric-card-chevron" aria-hidden />
            </span>
        </Link>
    );
}

export default MetricCard;
