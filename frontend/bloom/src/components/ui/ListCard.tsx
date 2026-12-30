import type { MouseEvent, ReactNode } from "react";
import { Link } from "react-router-dom";
import "./ui.css";

/** A list where every row is its own small card with a gap between rows: no hairlines. `flat` drops the cards: bare rows that tint on hover, like the logbook list. */
function ListCard({ children, label, flat }: { children: ReactNode; label?: string; flat?: boolean }) {
    return <ul className={`ui-list-card${flat ? " flat" : ""}`} aria-label={label}>{children}</ul>;
}

interface ListCardItemProps {
    children: ReactNode;
    leading?: ReactNode;
    trailing?: ReactNode;
    /** The event's `currentTarget` is the row: the anchor for a `Sheet` about it. */
    onClick?: (e: MouseEvent<HTMLButtonElement>) => void;
    /** The page the row opens: it is a link. */
    to?: string;
    /** Keyboard focus in a list that is steered from elsewhere (a search field): the row looks hovered. */
    highlighted?: boolean;
    /** Buttons of their own, beside the row's button (never inside it). */
    actions?: ReactNode;
    /** Layout only: lets a long list skip rendering off-screen rows. */
    className?: string;
}

/** One row: `leading` (an icon), the text, and `trailing` (a value), the value centred on the row. Give `onClick` and it is a button, `to` and it is a link. */
export function ListCardItem({ children, leading, trailing, onClick, to, highlighted, actions, className }: ListCardItemProps) {
    const content = (
        <>
            {leading}
            <span className="ui-list-card-main">{children}</span>
            {trailing && <span className="ui-list-card-trailing">{trailing}</span>}
        </>
    );
    return (
        <li className={`ui-list-card-item${highlighted ? " highlighted" : ""}${actions ? " has-actions" : ""}${className ? ` ${className}` : ""}`}>
            {to ? <Link to={to} className="ui-list-card-row">{content}</Link>
                : onClick ? <button type="button" className="ui-list-card-row" onClick={onClick}>{content}</button>
                : <div className="ui-list-card-row">{content}</div>}
            {actions && <span className="ui-list-card-actions">{actions}</span>}
        </li>
    );
}

export default ListCard;
