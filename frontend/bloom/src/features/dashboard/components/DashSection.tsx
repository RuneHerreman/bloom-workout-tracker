import type { ReactNode, Ref } from "react";
import TileGrid from "../../../components/ui/TileGrid.tsx";
import SectionHeader from "../../../components/ui/SectionHeader.tsx";
import "../../../assets/css/tiles.css";

interface DashSectionProps {
    id: string;
    title: string;
    /** The page with everything about this section. */
    to?: string;
    link?: string;
    children: ReactNode;
    /** Under the cards: the hidden ones, while editing. */
    footer?: ReactNode;
    ref?: Ref<HTMLElement>;
}

/** A titled group of dashboard cards with a link to its page. */
function DashSection({ id, title, to, link, children, footer, ref }: DashSectionProps) {
    return (
        <section ref={ref} className="dash-section" aria-labelledby={id}>
            <SectionHeader id={id} title={title} more={to && link ? { to, label: link } : undefined} />
            <TileGrid>{children}</TileGrid>
            {footer}
        </section>
    );
}

export default DashSection;
