import type { ReactNode } from "react";
import "./ui.css";

interface EmptyStateProps {
    /** An icon from components/icons at 18–20px: for a page that's off, missing or failed to load. */
    icon?: ReactNode;
    /** The one line: what's missing. */
    children: ReactNode;
    /** What to do about it: a button or link. */
    action?: ReactNode;
    /** `block`: centred with room around it, for an empty page or list. Default `inline`: one quiet line in a card. */
    variant?: "inline" | "block";
    /** Nothing here *yet*: faint shapes of what will be, above the line. Makes it a `block`. Not for errors or "no matches". */
    ghost?: "rows" | "chart";
    /** How many faint rows: 2 in a card, more on a page of its own. */
    rows?: number;
}

const BARS = [38, 55, 46, 70, 60, 84, 74];

/** Nothing here yet: one short line and maybe an action. Never a paragraph. */
function EmptyState({ icon, children, action, variant = "inline", ghost, rows = 2 }: EmptyStateProps) {
    return (
        <div className={`ui-empty ${ghost ? "block ghost" : variant}`}>
            {ghost === "rows" && (
                <span className="ui-empty-rows" aria-hidden>
                    {Array.from({ length: rows }, (_, i) => <span key={i}><i /><b /></span>)}
                </span>
            )}
            {ghost === "chart" && <span className="ui-empty-chart" aria-hidden>{BARS.map(h => <i key={h} style={{ height: `${h}%` }} />)}</span>}
            {icon && !ghost && <span className="ui-empty-icon" aria-hidden>{icon}</span>}
            <span className="ui-empty-text">{children}</span>
            {action && <span className="ui-empty-action">{action}</span>}
        </div>
    );
}

export default EmptyState;
