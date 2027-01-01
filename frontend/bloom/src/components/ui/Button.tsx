import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import { Link } from "react-router-dom";
import Tooltip, { type TooltipSide } from "./Tooltip.tsx";
import "./ui.css";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger" | "danger-ghost" | "link" | "soft";

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
    /** `primary`: the one main action on a screen. `secondary`: boxed, everything else. `ghost`: no box until hover
     *  (toolbars, card headers). `danger`: destructive, boxed in red. `danger-ghost`: destructive inside a list or menu.
     *  `link`: a text button inside a sentence or under a card. */
    variant?: ButtonVariant;
    size?: "sm" | "md";
    icon?: ReactNode;
    /** An icon after the label (a chevron). */
    iconEnd?: ReactNode;
    /** Only the icon shows; `label` names it and shows as a tooltip. */
    iconOnly?: boolean;
    /** The accessible name and tooltip of an icon-only button. */
    label?: string;
    /** Where that tooltip shows; beside it in a narrow column of icons. */
    tipSide?: TooltipSide;
    /** A route: renders a link that looks like the button. */
    to?: string;
    /** With `to`: open it in a new tab (a guide next to work in progress). */
    newTab?: boolean;
    /** Stretch to the container's width. */
    block?: boolean;
    busy?: boolean;
}

/** Every button in Bloom: one height per size, the label centred on its line, icons scaled with the text. */
const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
    { variant = "secondary", size = "md", icon, iconEnd, iconOnly, label, tipSide, to, newTab, block, busy, className, children, type = "button", disabled, ...rest }, ref) {
    const cls = ["ui-btn", variant, size === "sm" && "sm", iconOnly && "icon-only", block && "block", busy && "busy", className].filter(Boolean).join(" ");
    const content = <>{icon}{!iconOnly && children != null && <span className="ui-btn-label">{children}</span>}{iconEnd}</>;
    const name = iconOnly ? label ?? (typeof children === "string" ? children : undefined) : undefined;
    const el = to && !disabled
        ? <Link to={to} className={cls} aria-label={name} target={newTab ? "_blank" : undefined} rel={newTab ? "noreferrer" : undefined}>{content}</Link>
        : <button ref={ref} type={type} className={cls} aria-label={name} aria-busy={busy || undefined} disabled={disabled || busy} {...rest}>{content}</button>;
    return iconOnly && name ? <Tooltip text={name} side={tipSide}>{el}</Tooltip> : el;
});

export default Button;
