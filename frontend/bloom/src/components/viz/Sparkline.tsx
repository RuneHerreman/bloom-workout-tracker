interface SparklineProps {
    values: number[];
    /** Optional dots for the raw readings behind a smoothed line (weigh-ins under a trend). */
    dots?: (number | null)[];
    color?: string;
}

/** A tiny line for a card: no axes, scaled to its own range, the last point marked. */
function Sparkline({ values, dots, color = "var(--viz-1)" }: SparklineProps) {
    if (values.length < 2) return <span className="sparkline sparkline-empty" aria-hidden />;
    const all = [...values, ...(dots ?? []).filter((d): d is number => d != null)];
    const lo = Math.min(...all), hi = Math.max(...all);
    const span = hi - lo || 1;
    const x = (i: number) => (i / (values.length - 1)) * 100;
    const y = (v: number) => 36 - ((v - lo) / span) * 32;
    const line = values.map((v, i) => `${x(i).toFixed(2)},${y(v).toFixed(2)}`).join(" ");
    return (
        <svg className="sparkline" viewBox="-2 0 104 40" preserveAspectRatio="none" aria-hidden>
            {dots?.map((d, i) => d == null ? null : <circle key={i} cx={x(i)} cy={y(d)} r="1.4" className="sparkline-dot" />)}
            <polyline points={line} fill="none" stroke={color} strokeWidth="1.75" vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" />
        </svg>
    );
}

export default Sparkline;
