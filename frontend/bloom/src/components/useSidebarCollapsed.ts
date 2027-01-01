import { useState } from "react";
import { useBelow } from "../hooks/useBelow.ts";

/** Kept per device, and apart for a narrow window, where the sidebar starts as icons so the page gets the room. */
const key = (narrow: boolean) => `bloom.sidebar${narrow ? ".narrow" : ""}`;

const read = (narrow: boolean): boolean => {
    try { return (localStorage.getItem(key(narrow)) ?? (narrow ? "icons" : "full")) === "icons"; } catch { return narrow; }
};

export function useSidebarCollapsed(): { collapsed: boolean; toggle: () => void } {
    const narrow = useBelow("lg");
    const [, redraw] = useState(0);
    const collapsed = read(narrow);
    const toggle = () => {
        try { localStorage.setItem(key(narrow), collapsed ? "full" : "icons"); } catch { /* no storage: it stays as it is */ }
        redraw(n => n + 1);
    };
    return { collapsed, toggle };
}
