import type { ReactNode } from "react";
import "../../../assets/css/insights-shared.css";
import "../insights.css";

/** Tooltip body shared by every Insights chart; styled by .viz-tooltip in insights.css. */
export function VizTooltip({ title, rows }: { title: string; rows: { label: string; value: ReactNode; color?: string }[] }) {
    return (
        <div className="viz-tooltip">
            <p className="viz-tooltip-title">{title}</p>
            {rows.map(r => (
                <p key={r.label} className="viz-tooltip-row">
                    {r.color && <span className="viz-tooltip-swatch" style={{ background: r.color }} />}
                    <span className="viz-tooltip-label">{r.label}</span>
                    <span className="viz-tooltip-value">{r.value}</span>
                </p>
            ))}
        </div>
    );
}

/** Axis tick styling: recessive, tabular numbers. */
export const AXIS_TICK = { fill: "var(--ink-muted)", fontSize: "0.6875rem" } as const;

