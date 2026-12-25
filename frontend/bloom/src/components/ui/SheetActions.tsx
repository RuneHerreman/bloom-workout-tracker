import type { ReactNode } from "react";
import "./ui.css";

/** The foot of a popup: one button as wide as the popup. A second action (delete, skip) sits small on its left. No Cancel: the × closes. */
function SheetActions({ children, className }: { children: ReactNode; className?: string }) {
    return <div className={`ui-sheet-actions${className ? ` ${className}` : ""}`}>{children}</div>;
}

export default SheetActions;
