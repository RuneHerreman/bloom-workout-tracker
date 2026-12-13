import { Link } from "react-router-dom";
import { ChevronLeft } from "lucide-react";
import Segmented from "../../../components/general/Segmented.tsx";
import LoadView from "../components/LoadView.tsx";
import DayNav from "../metric/DayNav.tsx";
import type { MetricDef } from "../metrics.ts";
import { RANGES } from "../range.ts";
import { usePeriod } from "./shared.ts";
import "../../../assets/css/insights-shared.css";
import "../metric/metric.css";

/** Training load has three lines, daily bars and its own explanations, so it brings its own charts in the metric frame. */
export function LoadMetric({ def }: { def: MetricDef }) {
    const p = usePeriod(def);
    return (
        <div className="metric-page">
            <header className="metric-top">
                <Link to="/insights" className="metric-back"><ChevronLeft size={18} aria-hidden />Insights</Link>
                <h1 className="metric-title">{def.title}</h1>
            </header>
            <div className="metric-range-tray">
                <Segmented label="Range" options={RANGES.map(r => ({ value: r, label: r }))} value={p.range} onChange={p.setRange} fill />
            </div>
            {p.range === "1D" && <DayNav day={p.today} today={p.realToday} onDay={p.setDay} />}
            <div className="load-page"><LoadView from={p.from} to={p.today} /></div>
        </div>
    );
}
