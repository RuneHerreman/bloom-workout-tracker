import type { ReactNode } from "react";
import SectionHeader from "../../../components/ui/SectionHeader.tsx";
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
            <SectionHeader id={id} title={title} more={{ to, label: link }} />
            <div className="dash-grid">{children}</div>
        </section>
    );
}

export default DashSection;
