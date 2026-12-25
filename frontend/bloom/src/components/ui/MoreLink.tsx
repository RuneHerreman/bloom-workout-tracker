import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { ChevronRight } from "../icons/index.tsx";
import "./ui.css";

/** A small "see more" link with a chevron icon (never a text arrow), e.g. "All exercises ›". */
function MoreLink({ to, state, children }: { to: string; state?: unknown; children: ReactNode }) {
    return (
        <Link to={to} state={state} className="widget-link more-link">
            <span className="ui-label">{children}</span><ChevronRight size={14} aria-hidden />
        </Link>
    );
}

export default MoreLink;
