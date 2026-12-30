import { createContext, useContext, useEffect, useState } from "react";
import type { ReactNode } from "react";

interface DarkModeContextValue {
    dark: boolean;
    toggle: () => void;
}

const DarkModeContext = createContext<DarkModeContextValue | null>(null);

const systemDark = () => window.matchMedia("(prefers-color-scheme: dark)");

export function DarkModeProvider({ children }: { children: ReactNode }) {
    // Your own choice (the toggle) wins; without one, Bloom follows the system's light or dark setting, live.
    const [dark, setDark] = useState(() => {
        const stored = localStorage.getItem("theme");
        return stored ? stored === "dark" : systemDark().matches;
    });
    useEffect(() => {
        const media = systemDark();
        const follow = (e: MediaQueryListEvent) => { if (!localStorage.getItem("theme")) setDark(e.matches); };
        media.addEventListener("change", follow);
        return () => media.removeEventListener("change", follow);
    }, []);

    // The home page is light only: leaving the pages under this puts it back.
    useEffect(() => {
        const root = document.documentElement.classList;
        root.toggle("dark", dark);
        return () => root.remove("dark");
    }, [dark]);

    function toggle() {
        setDark(d => {
            const next = !d;
            localStorage.setItem("theme", next ? "dark" : "light");
            return next;
        });
    }

    return (
        <DarkModeContext.Provider value={{ dark, toggle }}>
            {children}
        </DarkModeContext.Provider>
    );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useDarkModeContext() {
    const ctx = useContext(DarkModeContext);
    if (!ctx) throw new Error("useDarkModeContext must be used inside DarkModeProvider");
    return ctx;
}
