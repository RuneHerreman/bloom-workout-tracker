import type { ReactNode } from "react";
import MoreLink from "./MoreLink.tsx";
import "./ui.css";

interface SectionHeaderProps {
    title: string;
    /** For `aria-labelledby` on the section. */
    id?: string;
    /** The page with everything about this section: "Logbook" + chevron. */
    more?: { to: string; label: string; state?: unknown };
    actions?: ReactNode;
}

/** A section's serif title, an optional "see more" link on the right, and a faint hairline under it. */
function SectionHeader({ title, id, more, actions }: SectionHeaderProps) {
    return (
        <header className="ui-section-head">
            <h2 id={id} className="ui-section-title">{title}</h2>
            {(more || actions) && (
                <div className="ui-section-actions">
                    {actions}
                    {more && <MoreLink to={more.to} state={more.state}>{more.label}</MoreLink>}
                </div>
            )}
        </header>
    );
}

export default SectionHeader;
