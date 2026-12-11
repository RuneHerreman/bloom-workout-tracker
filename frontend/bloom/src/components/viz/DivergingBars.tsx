import { barPath } from "./barPath.ts";

interface DivergingBarsProps {
    /** One value per bar, oldest first; positive grows up, negative down from the zero line; null is an empty slot. */
    values: (number | null)[];
    /** Colours for above and below zero. */
    up?: string;
    down?: string;
}

/** Bars around a zero line, for a surplus or a deficit (energy balance per week). */
function DivergingBars({ values, up = "var(--viz-2)", down = "var(--viz-1)" }: DivergingBarsProps) {
    const hi = Math.max(1, ...values.map(v => Math.abs(v ?? 0)));
    const n = values.length;
    const w = 100 / n;
    const h = (v: number) => Math.max(1.5, (Math.abs(v) / hi) * 18);
    return (
        <svg className="minibars" viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden>
            <line x1="0" x2="100" y1="20" y2="20" className="minibars-zero" vectorEffect="non-scaling-stroke" />
            {values.map((v, i) => v == null ? null : (
                <path key={i} d={barPath(i * w + w * 0.18, v >= 0 ? 20 - h(v) : 20, w * 0.64, h(v), 1, v >= 0 ? "top" : "bottom")} fill={v >= 0 ? up : down} />
            ))}
        </svg>
    );
}

export default DivergingBars;
