import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import Card from "./Card.tsx";
import "./ui.css";

interface MetricTileProps {
    title: string;
    /** The period the chart covers: "Last 7 days", "Today". */
    period: string;
    /** A mini chart (Sparkline, MiniBars, DotGrid, TargetBar), in a box of fixed height so tiles line up. */
    chart?: ReactNode;
    value?: ReactNode;
    /** Small after the value: "kg", "this week". */
    unit?: string;
    /** Shown instead of chart and value when there's nothing yet. */
    empty?: string;
    to: string;
    state?: unknown;
    /** A shorter tile: the number first, with a thin bar under it. */
    compact?: boolean;
    /** Title and period show; the chart and number are one grey block of their final size. */
    loading?: boolean;
}

/**
 * The dashboard tile: title, period, a mini chart, then one number. The whole tile is the link, so no chevron.
 * Loading has exactly the height of the loaded tile.
 */
function MetricTile({ title, period, chart, value, unit, empty, to, state, compact, loading }: MetricTileProps) {
    const word = !loading && !empty && typeof value === "string" && /^[^0-9]*[A-Za-z][^0-9]*$/.test(value);
    // "381 · 258 · 566" gets a smaller size on half a small phone.
    const long = !loading && !empty && typeof value === "string" && value.length > 12;
    const inner = (
        <>
            <span className="ui-tile-head">
                <span className="ui-tile-title">{title}</span>
                <span className="ui-tile-period">{period}</span>
            </span>
            {loading ? (
                <span className="ui-tile-bones skeleton" aria-hidden>
                    <span className="ui-tile-chart" />
                    <span className="ui-tile-foot"><span className="ui-tile-value">{"\u00a0"}</span></span>
                </span>
            ) : (
                <>
                    <span className="ui-tile-chart">{empty ? <span className="ui-tile-empty">{empty}</span> : chart}</span>
                    <span className="ui-tile-foot">
                        <span className={`ui-tile-value${word ? " is-word" : ""}${long ? " is-long" : ""}`}>
                            {empty ? "–" : value}{!empty && unit && <>{" "}<span className="ui-tile-unit">{unit}</span></>}
                        </span>
                    </span>
                </>
            )}
        </>
    );
    const cls = `ui-tile${compact ? " compact" : ""}`;
    return loading
        ? <Card className={cls} aria-busy="true">{inner}</Card>
        : <Card as={Link} to={to} state={state} className={cls}>{inner}</Card>;
}

/** A tile that is still loading, in its final size. */
export function SkeletonTile({ period = "\u00a0", ...props }: Pick<MetricTileProps, "title" | "compact"> & { period?: string }) {
    return <MetricTile {...props} period={period} to="" loading />;
}

export default MetricTile;
