import { Children, type ReactNode } from "react";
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
    /** What a short name stands for, on hover. */
    title?: string;
}

/** A filter chip, or a plain label chip without `onClick`. Same look as `Segmented`. */
function Chip({ children, selected, onClick, icon, sub, tone, disabled, title }: ChipProps) {
    const cls = `ui-chip${selected ? " selected" : ""}${sub ? " sub" : ""}${tone ? ` ${tone}` : ""}`;
    const label = Children.toArray(children).every(c => typeof c !== "object") ? <span className="ui-label">{children}</span> : children;
    return onClick
        ? <button type="button" className={cls} aria-pressed={!!selected} disabled={disabled} title={title} onClick={onClick}>{icon}{label}</button>
        : <span className={cls} title={title}>{icon}{label}</span>;
}

export default Chip;
