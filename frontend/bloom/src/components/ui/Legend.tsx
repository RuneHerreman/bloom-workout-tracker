import type { CSSProperties, ReactNode } from "react";
import InfoHint from "../general/InfoHint.tsx";
import "./ui.css";
import {t} from "../../i18n/index.ts";

export interface LegendItem {
    label: string;
    /** A CSS colour (use a token: `var(--chart-1)`). */
    color: string;
    /** The mark it stands for, drawn as in the chart: a line, a dot, an open dot (single readings), a bar (default) or a dashed line. */
    kind?: "line" | "dot" | "reading" | "bar" | "dashed";
    /** What the series means; opens from an (i) next to the label. */
    hint?: ReactNode;
}

/** Swatches in one row, wrapping on narrow widths. Descriptions live in an `InfoHint`, not in a stacked list. `end`: a control after the last one. */
function Legend({ items, end }: { items: LegendItem[]; end?: ReactNode }) {
    return (
        <ul className="ui-legend">
            {items.map(i => (
                <li key={i.label} className="ui-legend-item">
                    <span aria-hidden className={`ui-legend-swatch${i.kind && i.kind !== "bar" ? ` ${i.kind}` : ""}`} style={{ "--swatch": i.color } as CSSProperties} />
                    <span>{i.label}</span>
                    {i.hint && <InfoHint title={i.label} label={t("About {label}", { label: i.label })}>{i.hint}</InfoHint>}
                </li>
            ))}
            {end && <li className="ui-legend-item">{end}</li>}
        </ul>
    );
}

export default Legend;
