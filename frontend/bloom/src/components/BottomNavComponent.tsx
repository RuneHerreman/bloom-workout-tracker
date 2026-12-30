import { NavLink, useLocation, useNavigate } from "react-router-dom";
import { useEffect, useState } from "react";
import { LayoutDashboard, BookOpen, TrendingUp, Plus, Menu, Moon, Sun, LogOut, UserRound, X, Utensils, Dumbbell, ScanBarcode, Scale, Sick, Bandage, type Icon as IconComponent } from "./icons/index.tsx";
import "../assets/css/sidebar.css";
import "../assets/css/bottom-nav.css";
import { getMe } from "../features/auth/api.ts";
import type { User } from "../features/auth/api.ts";
import { useDarkModeContext } from "../context/DarkModeContext.tsx";
import { useAuth } from "../context/AuthContext.tsx";
import { usePreferences } from "../context/PreferencesContext.tsx";
import { prefetchRoute } from "../routePrefetch.ts";
import { visibleGroups } from "./navigation.ts";
import { useSickPeriods } from "../features/sick-days/api.ts";
import { sickNow } from "../features/sick-days/sickDays.ts";
import { t } from "../i18n/index.ts";

function tabClass({ isActive }: { isActive: boolean }) {
    return `tab-item${isActive ? " active" : ""}`;
}

type Sheet = "more" | "log" | null;

interface Tab { to: string; label: string; icon: IconComponent }

/** One action in the + sheet: what to log, and where that happens. */
interface LogAction { label: string; hint: string; icon: IconComponent; go: () => void }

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
    const sick = sickNow(useSickPeriods());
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
        ? { to: "/food", label: t("Food"), icon: Utensils }
        : { to: "/insights", label: t("Insights"), icon: TrendingUp };
    const tabs = ["/dashboard", "/logbook", fourth.to];
    const groups = visibleGroups(preferences, tabs);
    const moreActive = !tabs.some(entry => pathname.startsWith(entry)) && pathname !== "/";

    const go = (to: string, state?: unknown) => () => { close(); navigate(to, { state }); };
    const actions: LogAction[] = [
        { label: t("Workout"), hint: t("Start a session"), icon: Dumbbell, go: go("/logbook", { openStart: true }) },
        ...(nutritionOn ? [
            { label: t("Food"), hint: t("Search or add"), icon: Utensils, go: go("/food", { addFood: true }) },
            { label: t("Scan"), hint: t("A barcode"), icon: ScanBarcode, go: go("/food", { addFood: true, scan: true }) },
        ] : []),
        { label: t("Weight"), hint: t("Today's weigh-in"), icon: Scale, go: go("/dashboard", { logWeight: true }) },
        ...(preferences.modules.sickDays ? [{ label: sick ? t("I'm better") : t("I'm sick"), hint: t("Sick days"), icon: Sick, go: go("/dashboard", { sick: true }) },
            { label: t("Injury"), hint: t("Train around it"), icon: Bandage, go: go("/profile/body", { injury: true }) }] : []),
    ];

    return (
        <>
            <nav className="tab-bar" aria-label={t("Main")}>
                <NavLink to="/dashboard" className={tabClass} onPointerDown={() => prefetchRoute("/dashboard")} onClick={close}>
                    {({ isActive }) => <><LayoutDashboard size={20} filled={isActive} /><span>{t("Home")}</span></>}
                </NavLink>
                <NavLink to="/logbook" className={tabClass} onPointerDown={() => prefetchRoute("/logbook")} onClick={close}>
                    {({ isActive }) => <><BookOpen size={20} filled={isActive} /><span>{t("Logbook")}</span></>}
                </NavLink>
                <button
                    type="button"
                    className={`tab-log${sheet === "log" ? " open" : ""}`}
                    aria-label={t("Log")}
                    aria-expanded={sheet === "log"}
                    aria-controls="log-sheet"
                    onClick={() => toggleSheet("log")}
                >
                    <Plus size={24} aria-hidden />
                </button>
                <NavLink to={fourth.to} className={tabClass} onPointerDown={() => prefetchRoute(fourth.to)} onClick={close}>
                    {({ isActive }) => <><fourth.icon size={20} filled={isActive} /><span>{t(fourth.label)}</span></>}
                </NavLink>
                <button
                    type="button"
                    className={`tab-item${moreActive || sheet === "more" ? " active" : ""}`}
                    aria-expanded={sheet === "more"}
                    aria-controls="more-sheet"
                    onClick={() => toggleSheet("more")}
                >
                    {sheet === "more" ? <X size={20} aria-hidden /> : <Menu size={20} aria-hidden />}<span>{t("More")}</span>
                </button>
            </nav>

            {sheet && <div className="more-backdrop" onClick={close} />}

            <div id="log-sheet" className={`more-sheet log-sheet${sheet === "log" ? " open" : ""}`} aria-hidden={sheet !== "log"}>
                <p className="more-title">{t("Log")}</p>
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
                        {g.title && <p className="more-title">{t(g.title)}</p>}
                        <div className="more-grid">
                            {g.pages.map(p => (
                                <NavLink key={p.to} to={p.to} className="nav-item more-item" onClick={close}>
                                    {({ isActive }) => <><p.icon size={18} filled={isActive} /> <span className="ui-label">{t(p.short ?? p.label)}</span></>}
                                </NavLink>
                            ))}
                        </div>
                    </div>
                ))}
                <div className="more-row">
                    <NavLink to="/profile" className="nav-item more-item" onClick={close}><UserRound size={18} aria-hidden /> <span className="ui-label">{user?.username ?? t("Profile")}</span></NavLink>
                    <button type="button" className="nav-item more-item" onClick={toggle}>
                        {dark ? <Sun size={18} aria-hidden /> : <Moon size={18} aria-hidden />} <span className="ui-label">{dark ? t("Light mode") : t("Dark mode")}</span>
                    </button>
                    <button type="button" className="nav-item more-item danger" onClick={logout}>
                        <LogOut size={18} aria-hidden /> <span className="ui-label">{t("Log out")}</span>
                    </button>
                </div>
            </div>
        </>
    );
}
