import type { ReactNode } from "react";
import "./ui.css";

interface ChipProps {
    children: ReactNode;
    /** Selected (a filter that is on). Chips with `onClick` are toggle buttons. */
    selected?: boolean;
    onClick?: () => void;
    /** A small icon before the label. */
    icon?: ReactNode;
    /** A smaller, dashed chip that narrows a parent chip (a muscle inside its area). */
    sub?: boolean;
}

/** A filter chip, or a plain label chip without `onClick`. Same look as `Segmented`. */
function Chip({ children, selected, onClick, icon, sub }: ChipProps) {
    const cls = `ui-chip${selected ? " selected" : ""}${sub ? " sub" : ""}`;
    return onClick
        ? <button type="button" className={cls} aria-pressed={!!selected} onClick={onClick}>{icon}{children}</button>
        : <span className={cls}>{icon}{children}</span>;
}

export default Chip;
