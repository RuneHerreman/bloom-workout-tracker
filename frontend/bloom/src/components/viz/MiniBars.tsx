import { barPath } from "./barPath.ts";

interface MiniBarsProps {
    /** One value per bar, oldest first; null is a day without data (an empty slot). */
    values: (number | null)[];
    /**
     * Parts of each bar, bottom first (sleep stages): bar i is split in proportion to `parts[k].values[i]`. A bar
     * whose parts are all missing is drawn whole in `color`.
     */
    parts?: { color: string; values: (number | null)[] }[];
    /** A dashed line across the bars (a target). */
    target?: number | null;
    /** The last bar is today: drawn lighter while the day is still going. */
    lastIsToday?: boolean;
    color?: string;
}

/** A row of small bars for a card (seven days of steps, calories), with an optional target line; bars may be stacked. */
function MiniBars({ values, parts, target, lastIsToday, color = "var(--viz-1)" }: MiniBarsProps) {
    const hi = Math.max(1, target ?? 0, ...values.map(v => v ?? 0));
    const n = values.length;
    const w = 100 / n;
    const h = (v: number) => (v / hi) * 36;
    return (
        <svg className="minibars" viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden>
            {values.map((v, i) => {
                const x = i * w + w * 0.18, bw = w * 0.64;
                const opacity = lastIsToday && i === n - 1 ? 0.45 : 1;
                if (v == null) return <path key={i} d={barPath(x, 38.5, bw, 1.5, 1)} fill="var(--border)" />;
                const bh = Math.max(1.5, h(v));
                const split = (parts ?? []).map(p => ({ color: p.color, v: p.values[i] ?? 0 })).filter(p => p.v > 0);
                const sum = split.reduce((a, p) => a + p.v, 0);
                if (!sum) return <path key={i} d={barPath(x, 40 - bh, bw, bh, 1)} fill={color} opacity={opacity} />;
                // Bottom up; only the top part is rounded.
                let y = 40;
                return (
                    <g key={i} opacity={opacity}>
                        {split.map((p, k) => {
                            const ph = (p.v / sum) * bh;
                            y -= ph;
                            return k === split.length - 1
                                ? <path key={k} d={barPath(x, y, bw, ph, 1)} fill={p.color} />
                                : <rect key={k} x={x} y={y} width={bw} height={ph} fill={p.color} />;
                        })}
                    </g>
                );
            })}
            {target != null && <line x1="0" x2="100" y1={40 - h(target)} y2={40 - h(target)} className="minibars-target" vectorEffect="non-scaling-stroke" />}
        </svg>
    );
}

export default MiniBars;
