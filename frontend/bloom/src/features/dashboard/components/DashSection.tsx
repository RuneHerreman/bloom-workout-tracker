import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { ChevronRight } from "lucide-react";
import "../../../assets/css/tiles.css";

interface DashSectionProps {
    id: string;
    title: string;
    /** The page with everything about this section. */
    to: string;
    link: string;
    children: ReactNode;
}

/** A titled group of dashboard cards with a link to its page. */
function DashSection({ id, title, to, link, children }: DashSectionProps) {
    return (
        <section className="dash-section" aria-labelledby={id}>
            <header className="dash-section-head">
                <h2 id={id} className="dash-section-title">{title}</h2>
                <Link to={to} className="dash-section-link">{link}<ChevronRight size={15} aria-hidden /></Link>
            </header>
            <div className="dash-grid">{children}</div>
        </section>
    );
}

export default DashSection;
