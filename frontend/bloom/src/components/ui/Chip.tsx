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
    /** `danger`: something that didn't work out (a name with no match). */
    tone?: "danger";
    disabled?: boolean;
}

/** A filter chip, or a plain label chip without `onClick`. Same look as `Segmented`. */
function Chip({ children, selected, onClick, icon, sub, tone, disabled }: ChipProps) {
    const cls = `ui-chip${selected ? " selected" : ""}${sub ? " sub" : ""}${tone ? ` ${tone}` : ""}`;
    return onClick
        ? <button type="button" className={cls} aria-pressed={!!selected} disabled={disabled} onClick={onClick}>{icon}{children}</button>
        : <span className={cls}>{icon}{children}</span>;
}

export default Chip;
