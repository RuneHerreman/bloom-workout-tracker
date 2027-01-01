import type { ComponentProps, ReactElement } from "react";
import { ResponsiveContainer } from "recharts";
import Skeleton from "../general/Skeleton.tsx";
import ChartReadout from "../ui/ChartReadout.tsx";
import Legend, { type LegendItem } from "../ui/Legend.tsx";
import "./charts.css";

interface GraphProps {
    /** What it shows, for who can't see it. */
    label: string;
    legend: LegendItem[];
    /** Nothing to show yet: grey in the exact size of what comes. Only the first time; after that the old line stays until `useEasedChart` moves it. */
    loading?: boolean;
    /** Why there is no line, in its place. */
    empty?: string;
    rest?: ComponentProps<typeof ChartReadout>["rest"];
    side?: ComponentProps<typeof ChartReadout>["side"];
    /** The Recharts chart. */
    children?: ReactElement;
}

const Ghost = ({ width }: { width: string }) => <span className="graph-ghost"><Skeleton width={width} height="0.8em" /></span>;

/** A Recharts graph with its headline above and its legend below. It keeps one height while it loads, when it's empty and when it changes. */
function Graph({ label, legend, loading, empty, rest, side, children }: GraphProps) {
    return (
        <>
            {loading || !rest ? (
                <div className="ui-readout" aria-hidden>
                    <div className="ui-readout-main"><span className="ui-readout-label"><Ghost width="2.5rem" /></span><span className="ui-readout-value"><Ghost width="5rem" /></span></div>
                    <div className="ui-readout-side"><span className="ui-readout-label"><Ghost width="3rem" /></span><span className="ui-readout-diff"><Ghost width="7rem" /></span></div>
                </div>
            ) : <ChartReadout rest={rest} side={side} />}
            {loading ? <div className="viz-chart graph-box" role="status" aria-label={label} aria-busy><Skeleton height="100%" radius="var(--radius-md)" /></div>
                : empty ? <div className="viz-chart graph-box graph-empty"><p className="ui-field-hint">{empty}</p></div>
                    : <div className="viz-chart graph-box" role="img" aria-label={label}><ResponsiveContainer width="100%" height="100%">{children}</ResponsiveContainer></div>}
            <Legend items={legend} />
        </>
    );
}

export default Graph;
