import { useEffect, useRef } from "react";
import type { ReactNode } from "react";
import SidebarComponent from "./SidebarComponent.tsx";
import BottomNavComponent from "./BottomNavComponent.tsx";
import { DarkModeProvider, useDarkModeContext } from "../context/DarkModeContext.tsx";
import { ToastProvider } from "../context/ToastContext.tsx";
import { prefetchAppInBackground } from "../routePrefetch.ts";
import { useScrollMemory } from "./useScrollMemory.ts";

function AppLayoutInner({ children }: { children: ReactNode }) {
    const { dark } = useDarkModeContext();
    const main = useRef<HTMLElement>(null);
    useScrollMemory(main);

    useEffect(() => {
        document.documentElement.classList.toggle("dark", dark);
    }, [dark]);

    useEffect(() => { prefetchAppInBackground(); }, []);

    return (
        <div className="app-layout">
            <SidebarComponent />
            <main className="app-main" ref={main}>
                {children}
            </main>
            <BottomNavComponent />
        </div>
    );
}

function AppLayout({ children }: { children: ReactNode }) {
    return (
        <DarkModeProvider>
            <ToastProvider>
                <AppLayoutInner>{children}</AppLayoutInner>
            </ToastProvider>
        </DarkModeProvider>
    );
}

export default AppLayout;
