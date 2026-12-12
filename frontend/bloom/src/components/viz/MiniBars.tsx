import { barPath } from "./barPath.ts";

interface MiniBarsProps {
    /** One value per bar, oldest first; null is a day without data (an empty slot). */
    values: (number | null)[];
    /** A dashed line across the bars (a target). */
    target?: number | null;
    /** The last bar is today: drawn lighter while the day is still going. */
    lastIsToday?: boolean;
    color?: string;
}

/** A row of small bars for a card (seven days of steps, calories), with an optional target line. */
function MiniBars({ values, target, lastIsToday, color = "var(--viz-1)" }: MiniBarsProps) {
    const hi = Math.max(1, target ?? 0, ...values.map(v => v ?? 0));
    const n = values.length;
    const w = 100 / n;
    const h = (v: number) => (v / hi) * 36;
    return (
        <svg className="minibars" viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden>
            {values.map((v, i) => {
                const bh = v == null ? 1.5 : Math.max(1.5, h(v));
                return <path key={i} d={barPath(i * w + w * 0.18, 40 - bh, w * 0.64, bh, 1)} fill={v == null ? "var(--border)" : color} opacity={lastIsToday && i === n - 1 ? 0.45 : 1} />;
            })}
            {target != null && <line x1="0" x2="100" y1={40 - h(target)} y2={40 - h(target)} className="minibars-target" vectorEffect="non-scaling-stroke" />}
        </svg>
    );
}

export default MiniBars;
