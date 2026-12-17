import type { ReactNode } from "react";

interface ProgressRingProps {
    /** 0..1; above 1 just fills the ring (going over isn't graded). */
    value: number;
    /** The text in the middle. */
    children?: ReactNode;
    /** CSS colour for the filled part; defaults to the primary green. */
    color?: string;
    size?: "md" | "lg";
    loading?: boolean;
}

const R = 42;
const C = 2 * Math.PI * R;

/** A ring that fills clockwise from the top, with its value in the middle. Decorative: the text says the numbers. */
function ProgressRing({ value, children, color, size = "md", loading }: ProgressRingProps) {
    const share = Math.max(0, Math.min(1, value));
    return (
        <span className={`progress-ring progress-ring-${size}`} style={color ? { ["--ring-color" as string]: color } : undefined}>
            <svg viewBox="0 0 100 100" aria-hidden>
                <circle className={`progress-ring-track${loading ? " skeleton-pulse" : ""}`} cx="50" cy="50" r={R} />
                {share > 0 && (
                    <circle className="progress-ring-fill" cx="50" cy="50" r={R} transform="rotate(-90 50 50)"
                        strokeDasharray={`${C * share} ${C}`} />
                )}
            </svg>
            {children != null && <span className="progress-ring-text">{children}</span>}
        </span>
    );
}

export default ProgressRing;
