import type { ReactNode } from "react";
import "./ui.css";

/** A small count or status next to a title or in a row: neutral, `accent` (new, on) or `danger`. */
function Badge({ children, tone, icon }: { children: ReactNode; tone?: "accent" | "danger" | "warn"; icon?: ReactNode }) {
    return <span className={`ui-badge${tone ? ` ${tone}` : ""}`}>{icon}{children}</span>;
}

export default Badge;
