import { Link2 } from "lucide-react";

interface SupersetLinkProps {
    /** This exercise and the one below it are in the same superset or circuit. */
    linked: boolean;
    onLink: () => void;
    onUnlink: () => void;
}

/**
 * Sits in the gap under an exercise card. Linked: a line joins the two cards, with a chain on it (press to cut it).
 * Not linked: a small chain that makes them a superset.
 */
function SupersetLink({ linked, onLink, onUnlink }: SupersetLinkProps) {
    const label = linked ? "Unlink superset" : "Superset with next";
    return (
        <div className={`superset-link${linked ? " linked" : ""}`}>
            <button type="button" aria-label={label} title={label} onClick={linked ? onUnlink : onLink}>
                <Link2 size={14} aria-hidden />
                <span>{linked ? "Superset" : "Superset with next"}</span>
            </button>
        </div>
    );
}

export default SupersetLink;
