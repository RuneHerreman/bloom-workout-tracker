import type { CSSProperties, ReactNode } from "react";
import InfoHint from "../general/InfoHint.tsx";
import "./ui.css";
import {t} from "../../i18n/index.ts";

export interface LegendItem {
    label: string;
    /** A CSS colour (use a token: `var(--chart-1)`). */
    color: string;
    /** A dashed line swatch, for targets. */
    dashed?: boolean;
    /** What the series means; opens from an (i) next to the label. */
    hint?: ReactNode;
}

/** Swatches in one row, wrapping on narrow widths. Descriptions live in an `InfoHint`, not in a stacked list. */
function Legend({ items }: { items: LegendItem[] }) {
    return (
        <ul className="ui-legend">
            {items.map(i => (
                <li key={i.label} className="ui-legend-item">
                    <span aria-hidden className={`ui-legend-swatch${i.dashed ? " dashed" : ""}`} style={{ "--swatch": i.color } as CSSProperties} />
                    <span>{i.label}</span>
                    {i.hint && <InfoHint title={i.label} label={t("About {label}", { label: i.label })}>{i.hint}</InfoHint>}
                </li>
            ))}
        </ul>
    );
}

export default Legend;
