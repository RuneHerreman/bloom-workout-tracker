import type { ReactNode } from "react";
import "./ui.css";

/** A list where every row is its own small card with a gap between rows: no hairlines. */
function ListCard({ children, label }: { children: ReactNode; label?: string }) {
    return <ul className="ui-list-card" aria-label={label}>{children}</ul>;
}

/** One row: `leading` (an icon), the text, and `trailing` (a value), the value centred on the row. Give `onClick` and it is a button. */
export function ListCardItem({ children, leading, trailing, onClick }: { children: ReactNode; leading?: ReactNode; trailing?: ReactNode; onClick?: () => void }) {
    const content = (
        <>
            {leading}
            <span className="ui-list-card-main">{children}</span>
            {trailing && <span className="ui-list-card-trailing">{trailing}</span>}
        </>
    );
    return (
        <li className="ui-list-card-item">
            {onClick ? <button type="button" className="ui-list-card-row" onClick={onClick}>{content}</button>
                : <div className="ui-list-card-row">{content}</div>}
        </li>
    );
}

export default ListCard;
