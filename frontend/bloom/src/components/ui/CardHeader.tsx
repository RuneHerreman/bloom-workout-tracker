import type { ReactNode } from "react";
import "./ui.css";

interface CardHeaderProps {
    title: string;
    subtitle?: ReactNode;
    /** A "?" behind the title: where the explanation goes, for who asks (`MethodHint`). */
    info?: ReactNode;
    /** A link or icon button on the right, `--card-inset` from the card's edge and centred on the title's first line. */
    action?: ReactNode;
    /** Heading level of the title; the card's place in the page decides it. */
    as?: "h2" | "h3" | "h4";
}

/** The title of a card (sans, no hairline under it) with a muted subtitle. */
function CardHeader({ title, subtitle, info, action, as: Heading = "h2" }: CardHeaderProps) {
    return (
        <div className="ui-card-head">
            <div className="ui-card-titles">
                {info ? <div className="ui-card-title-row"><Heading className="ui-card-title">{title}</Heading>{info}</div>
                    : <Heading className="ui-card-title">{title}</Heading>}
                {subtitle && <p className="ui-card-subtitle">{subtitle}</p>}
            </div>
            {action && <div className="ui-card-action">{action}</div>}
        </div>
    );
}

export default CardHeader;
