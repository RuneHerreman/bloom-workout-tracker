import type { ReactNode } from "react";
import "./ui.css";

interface Reading {
    label: string;
    value: string;
    unit?: string;
}

interface ChartReadoutProps {
    /** At rest: what the chart shows and its headline number ("Average", "81.9 kg"). */
    rest: Reading & { /** A small "?" behind the label. */ hint?: ReactNode };
    /** The hovered point; it swaps in place of `rest` (the date as label, the point's value). */
    hovered?: Reading | null;
    /** A smaller stat on the right ("Change", "+0.4 kg"); it stays while hovering. */
    side?: Reading & { tone?: "good" | "bad"; /** A small "?" behind the label. */ hint?: ReactNode };
    /** A second metric behind the chart: its own quiet line under the headline, for the same point. */
    behind?: Reading;
    /** One line for a small chart in a stack (GPX analysis): the title on the left, the value on the right. */
    compact?: boolean;
}

/** The headline above a chart, like the metric pages: a small label over a big number at the top left. It never changes height: hovering swaps the text, not the layout. */
function ChartReadout({ rest, hovered, side, behind, compact }: ChartReadoutProps) {
    const shown = hovered ?? rest;
    return (
        <div className={`ui-readout${compact ? " compact" : ""}`}>
            <div className="ui-readout-main" data-active={hovered ? true : undefined}>
                <span className="ui-readout-label">{shown.label}{!hovered && rest.hint}</span>
                <span className="ui-readout-value">{shown.value}{shown.unit && <span className="ui-readout-unit"> {shown.unit}</span>}</span>
            </div>
            {side && (
                <div className="ui-readout-side">
                    <span className="ui-readout-label">{side.label}{side.hint}</span>
                    <span className={`ui-readout-diff${side.tone ? ` tone-${side.tone}` : ""}`}>{side.value}{side.unit && <span className="ui-readout-unit"> {side.unit}</span>}</span>
                </div>
            )}
            {behind && (
                <div className="ui-readout-behind">
                    <span aria-hidden className="ui-readout-behind-line" />
                    <span className="ui-readout-behind-label">{behind.label}</span>
                    <span className="ui-readout-behind-value">{behind.value}{behind.unit && ` ${behind.unit}`}</span>
                </div>
            )}
        </div>
    );
}

export default ChartReadout;
