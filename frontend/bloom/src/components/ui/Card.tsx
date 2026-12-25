import type { ComponentPropsWithoutRef, CSSProperties, ElementType } from "react";
import { Link } from "react-router-dom";
import "./ui.css";

type CardProps<T extends ElementType> = {
    /** The element: a div by default; `Link` or `"button"` make it clickable. */
    as?: T;
    /** Inner padding; defaults to `--card-pad`. */
    padding?: string;
    /** Gets the pointer cursor and a focus ring. On by default for links and buttons. */
    interactive?: boolean;
} & Omit<ComponentPropsWithoutRef<T>, "as" | "padding">;

/** The dashboard card: a white surface, a very faint shadow, no border. */
function Card<T extends ElementType = "div">({ as, padding, interactive, className, style, ...rest }: CardProps<T>) {
    const Tag: ElementType = as ?? "div";
    const clickable = interactive ?? (Tag === Link || Tag === "button" || Tag === "a");
    const cls = ["ui-card", clickable && "ui-card-interactive", className].filter(Boolean).join(" ");
    const css = (padding ? { "--card-pad": padding, ...(style as CSSProperties) } : style) as CSSProperties | undefined;
    return <Tag className={cls} style={css} {...rest} />;
}

export default Card;
