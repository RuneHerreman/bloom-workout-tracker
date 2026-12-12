import type { ReactNode } from "react";
import "./ui.css";

/** Tiles in equal-height rows: 4 across, 3 at ≤1300, 2 at ≤1024 and 2 on phones (smaller tiles), never 1. */
function TileGrid({ children, label }: { children: ReactNode; label?: string }) {
    return <div className="ui-tile-grid" role={label ? "group" : undefined} aria-label={label}>{children}</div>;
}

export default TileGrid;
