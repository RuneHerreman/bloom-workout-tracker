interface TargetBarProps {
    value: number;
    /** The target's tick; without one the bar has no scale and stays empty. */
    target: number | null;
    color?: string;
}

/** Today's amount as a bar, the target as a tick a little before the end (so going over still shows). */
function TargetBar({ value, target, color = "var(--primary-light)" }: TargetBarProps) {
    const max = target ? Math.max(target * 1.2, value) : 1;
    const pct = (v: number) => `${Math.min(100, (v / max) * 100)}%`;
    return (
        <span className="targetbar" aria-hidden>
            <span className="targetbar-fill" style={{ width: target ? pct(value) : "0%", background: color }} />
            {target ? <span className="targetbar-tick" style={{ left: pct(target) }} /> : null}
        </span>
    );
}

export default TargetBar;
