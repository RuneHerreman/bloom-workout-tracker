import { useId } from "react";

interface DayLineProps {
    /** One value per equal slot from midnight to midnight; null where there is no reading (the line breaks, it never bridges). */
    values: (number | null)[];
    color?: string;
    /** Colours the line by height: `colors[i]` up to `bounds[i]`, the last colour above them all. */
    zones?: { bounds: number[]; colors: string[] };
}

const TOP = 2, BOTTOM = 38;

/** One whole day as a tiny line for a card: the day's shape, without axes. A day still going stops where it is now. */
function DayLine({ values, color = "var(--chart-1)", zones }: DayLineProps) {
    const id = useId();
    const present = values.filter((v): v is number => v != null);
    if (present.length < 2) return <span className="sparkline sparkline-empty" aria-hidden />;
    const lo = Math.min(...present), hi = Math.max(...present);
    const y = (v: number) => BOTTOM - ((v - lo) / (hi - lo || 1)) * (BOTTOM - TOP);
    let path = "", broken = true;
    values.forEach((v, i) => {
        if (v == null) { broken = true; return; }
        path += `${broken ? "M" : "L"}${i + 0.5},${y(v).toFixed(2)}`;
        broken = false;
    });
    // Hard edges at the zone bounds, top to bottom, so one path takes every zone's colour.
    const at = (v: number) => Math.min(1, Math.max(0, (y(v + 0.5) - TOP) / (BOTTOM - TOP)));
    const stops = zones?.colors.map((c, i) => ({ c, from: i < zones.bounds.length ? at(zones.bounds[i]) : 0, to: i > 0 ? at(zones.bounds[i - 1]) : 1 })).reverse();
    return (
        <svg className="sparkline" viewBox={`0 0 ${values.length} 40`} preserveAspectRatio="none" aria-hidden>
            {stops && (
                <linearGradient id={id} gradientUnits="userSpaceOnUse" x1={0} x2={0} y1={TOP} y2={BOTTOM}>
                    {stops.flatMap(s => [<stop key={`${s.c}a`} offset={s.from} stopColor={s.c} />, <stop key={`${s.c}b`} offset={s.to} stopColor={s.c} />])}
                </linearGradient>
            )}
            <path d={path} fill="none" stroke={stops ? `url(#${id})` : color} strokeWidth="1.5" vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" />
        </svg>
    );
}

export default DayLine;
