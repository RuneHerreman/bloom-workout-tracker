import type { ReactNode } from "react";
import { NavLink } from 'react-router-dom';

interface ButtonComponentProps {
    text: string;
    icon?: ReactNode;
    target?: string;
    style: string;
    onClick?: () => void;
    disabled?: boolean;
    /** Just the icon; `text` still names it, for screen readers and the tooltip. */
    iconOnly?: boolean;
}

function Button({ text, icon, target, style, onClick, disabled, iconOnly }: ButtonComponentProps) {
    if (onClick || disabled) {
        return (
            <button type="button" className={`button-component ${style ?? ""}${iconOnly ? " icon-only" : ""}`} onClick={onClick} disabled={disabled}
                aria-label={iconOnly ? text : undefined} title={iconOnly ? text : undefined}>
                {icon}
                {!iconOnly && text}
            </button>
        );
    }

    return (
        <NavLink to={target ?? "#"} className={`button-component ${style ?? ""}`}>
            {icon}
            {text}
        </NavLink>
    );
}

export default Button;