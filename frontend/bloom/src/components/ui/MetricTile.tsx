import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { ChevronRight } from "../icons/index.tsx";
import Skeleton, { SkeletonBars } from "../general/Skeleton.tsx";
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
    /** Title and period show; the chart and number are placeholders of their final size. */
    loading?: boolean;
}

/**
 * The dashboard tile (MacroFactor's anatomy): title, period, a mini chart, a hairline, then one number and a
 * chevron. The footer hairline is the only one in the card. Loading has exactly the height of the loaded tile.
 */
function MetricTile({ title, period, chart, value, unit, empty, to, state, compact, loading }: MetricTileProps) {
    const word = !loading && !empty && typeof value === "string" && /^[^0-9]*[A-Za-z][^0-9]*$/.test(value);
    const inner = (
        <>
            <span className="ui-tile-head">
                <span className="ui-tile-title">{title}</span>
                <span className="ui-tile-period">{period}</span>
            </span>
            <span className="ui-tile-chart">
                {loading ? (compact ? <Skeleton height="0.5rem" radius="var(--radius-round)" /> : <SkeletonBars />)
                    : empty ? <span className="ui-tile-empty">{empty}</span> : chart}
            </span>
            <span className="ui-tile-foot">
                <span className={`ui-tile-value${word ? " is-word" : ""}`}>
                    {loading ? <Skeleton width="4.5rem" height="1.2em" />
                        : <>{empty ? "–" : value}{!empty && unit && <span className="ui-tile-unit"> {unit}</span>}</>}
                </span>
                <ChevronRight size={18} className="ui-tile-chevron" aria-hidden />
            </span>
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
