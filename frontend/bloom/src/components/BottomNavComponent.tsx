import { NavLink, useLocation, useNavigate } from "react-router-dom";
import { useEffect, useState } from "react";
import { LayoutDashboard, BookOpen, TrendingUp, Plus, Menu, Moon, Sun, LogOut, UserRound, X, Apple, Dumbbell, ScanBarcode, Scale, type LucideIcon } from "lucide-react";
import "../assets/css/bottom-nav.css";
import { getMe } from "../features/auth/api.ts";
import type { User } from "../features/auth/api.ts";
import { useDarkModeContext } from "../context/DarkModeContext.tsx";
import { useAuth } from "../context/AuthContext.tsx";
import { usePreferences } from "../context/PreferencesContext.tsx";
import { prefetchRoute } from "../routePrefetch.ts";
import { visibleGroups } from "./navigation.ts";

function tabClass({ isActive }: { isActive: boolean }) {
    return `tab-item${isActive ? " active" : ""}`;
}

type Sheet = "more" | "log" | null;

interface Tab { to: string; label: string; icon: LucideIcon }

/** One action in the + sheet: what to log, and where that happens. */
interface LogAction { label: string; hint: string; icon: LucideIcon; go: () => void }

/**
 * Phone navigation: Home, Logbook, + (log anything), Food and More. Food gets its own tab (it's logged
 * daily); the rest lives in More, grouped the way the sidebar groups it.
 */
export default function MobileNavComponent() {
    const [sheet, setSheet] = useState<Sheet>(null);
    const [user, setUser] = useState<User | null>(null);
    const { dark, toggle } = useDarkModeContext();
    const { logout } = useAuth();
    const { preferences } = usePreferences();
    const nutritionOn = preferences.modules.nutrition;
    const navigate = useNavigate();
    const { pathname } = useLocation();

    useEffect(() => {
        getMe().then(setUser).catch(() => null);
    }, []);

    useEffect(() => {
        if (!sheet) return;
        const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setSheet(null); };
        document.addEventListener("keydown", onKey);
        return () => document.removeEventListener("keydown", onKey);
    }, [sheet]);

    const close = () => setSheet(null);
    const toggleSheet = (s: Exclude<Sheet, null>) => setSheet(cur => (cur === s ? null : s));

    // With nutrition off, Insights takes Food's tab.
    const fourth: Tab = nutritionOn
        ? { to: "/food", label: "Food", icon: Apple }
        : { to: "/insights", label: "Insights", icon: TrendingUp };
    const tabs = ["/dashboard", "/logbook", fourth.to];
    const groups = visibleGroups(m => preferences.modules[m], tabs);
    const moreActive = !tabs.some(t => pathname.startsWith(t)) && pathname !== "/";

    const go = (to: string, state?: unknown) => () => { close(); navigate(to, { state }); };
    const actions: LogAction[] = [
        { label: "Workout", hint: "Start a session", icon: Dumbbell, go: go("/logbook", { openStart: true }) },
        ...(nutritionOn ? [
            { label: "Food", hint: "Search or add", icon: Apple, go: go("/food", { addFood: true }) },
            { label: "Scan", hint: "A barcode", icon: ScanBarcode, go: go("/food", { addFood: true, scan: true }) },
        ] : []),
        { label: "Weight", hint: "Today's weigh-in", icon: Scale, go: go("/dashboard", { logWeight: true }) },
    ];

    return (
        <>
            <nav className="tab-bar" aria-label="Main">
                <NavLink to="/dashboard" className={tabClass} onPointerDown={() => prefetchRoute("/dashboard")} onClick={close}>
                    <LayoutDashboard size={20} aria-hidden /><span>Home</span>
                </NavLink>
                <NavLink to="/logbook" className={tabClass} onPointerDown={() => prefetchRoute("/logbook")} onClick={close}>
                    <BookOpen size={20} aria-hidden /><span>Logbook</span>
                </NavLink>
                <button
                    type="button"
                    className={`tab-log${sheet === "log" ? " open" : ""}`}
                    aria-label="Log"
                    aria-expanded={sheet === "log"}
                    aria-controls="log-sheet"
                    onClick={() => toggleSheet("log")}
                >
                    <Plus size={24} aria-hidden />
                </button>
                <NavLink to={fourth.to} className={tabClass} onPointerDown={() => prefetchRoute(fourth.to)} onClick={close}>
                    <fourth.icon size={20} aria-hidden /><span>{fourth.label}</span>
                </NavLink>
                <button
                    type="button"
                    className={`tab-item${moreActive || sheet === "more" ? " active" : ""}`}
                    aria-expanded={sheet === "more"}
                    aria-controls="more-sheet"
                    onClick={() => toggleSheet("more")}
                >
                    {sheet === "more" ? <X size={20} aria-hidden /> : <Menu size={20} aria-hidden />}<span>More</span>
                </button>
            </nav>

            {sheet && <div className="more-backdrop" onClick={close} />}

            <div id="log-sheet" className={`more-sheet log-sheet${sheet === "log" ? " open" : ""}`} aria-hidden={sheet !== "log"}>
                <p className="more-title">Log</p>
                <div className="log-actions">
                    {actions.map(a => (
                        <button key={a.label} type="button" className="log-action" onClick={a.go}>
                            <span className="log-action-icon"><a.icon size={20} aria-hidden /></span>
                            <span className="log-action-label">{a.label}</span>
                            <span className="log-action-hint">{a.hint}</span>
                        </button>
                    ))}
                </div>
            </div>

            <div id="more-sheet" className={`more-sheet${sheet === "more" ? " open" : ""}`} aria-hidden={sheet !== "more"}>
                {groups.map(g => (
                    <div key={g.title ?? "top"} className="more-group">
                        {g.title && <p className="more-title">{g.title}</p>}
                        <div className="more-grid">
                            {g.pages.map(p => (
                                <NavLink key={p.to} to={p.to} className="more-item" onClick={close}>
                                    <p.icon size={18} aria-hidden /> {p.short ?? p.label}
                                </NavLink>
                            ))}
                        </div>
                    </div>
                ))}
                <div className="more-row">
                    <NavLink to="/profile" className="more-item" onClick={close}><UserRound size={18} aria-hidden /> {user?.username ?? "Profile"}</NavLink>
                    <button type="button" className="more-item" onClick={toggle}>
                        {dark ? <Sun size={18} aria-hidden /> : <Moon size={18} aria-hidden />} {dark ? "Light mode" : "Dark mode"}
                    </button>
                    <button type="button" className="more-item danger" onClick={logout}>
                        <LogOut size={18} aria-hidden /> Log out
                    </button>
                </div>
            </div>
        </>
    );
}
