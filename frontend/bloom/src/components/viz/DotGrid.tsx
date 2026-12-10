interface DotGridProps {
    /** One square per day, oldest first; true is a day that counts (trained, logged, weighed in). */
    days: boolean[];
    color?: string;
}

/** A habit at a glance: the last 30 days as rows of ten squares (MacroFactor's habit cards). */
function DotGrid({ days, color = "var(--primary-light)" }: DotGridProps) {
    return (
        <span className="dotgrid" aria-hidden style={{ ["--dot-color" as string]: color }}>
            {days.map((on, i) => <span key={i} className={on ? "on" : undefined} />)}
        </span>
    );
}

export default DotGrid;
