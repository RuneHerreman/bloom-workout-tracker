import type { ReactNode } from "react";
import "./ui.css";

interface EmptyStateProps {
    /** An icon from components/icons at 18–20px. */
    icon?: ReactNode;
    /** The one line: what's missing. */
    children: ReactNode;
    /** What to do about it: a button or link. */
    action?: ReactNode;
    /** `block`: centred with room around it, for an empty page or list. Default `inline`: one quiet line in a card. */
    variant?: "inline" | "block";
}

/** Nothing here yet: an icon, one short line and maybe an action. Never a paragraph. */
function EmptyState({ icon, children, action, variant = "inline" }: EmptyStateProps) {
    return (
        <div className={`ui-empty ${variant}`}>
            {icon && <span className="ui-empty-icon" aria-hidden>{icon}</span>}
            <span className="ui-empty-text">{children}</span>
            {action && <span className="ui-empty-action">{action}</span>}
        </div>
    );
}

export default EmptyState;
