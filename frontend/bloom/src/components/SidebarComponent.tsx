import { NavLink } from "react-router-dom";
import { useEffect, useState } from "react";
import { Moon, Sun, LogOut, UserRound } from "./icons/index.tsx";
import { visibleGroups } from "./navigation.ts";
import "../assets/css/sidebar.css";
import { prefetchRoute } from "../routePrefetch.ts";
import { getMe, lastUser, type LastUser } from "../features/auth/api.ts";
import { useDarkModeContext } from "../context/DarkModeContext.tsx";
import { useAuth } from "../context/AuthContext.tsx";
import Skeleton from "./general/Skeleton.tsx";
import { usePreferences } from "../context/PreferencesContext.tsx";
import { t } from "../i18n/index.ts";


function navClass({ isActive }: { isActive: boolean }) {
    return `nav-item${isActive ? " active" : ""}`;
}

function SidebarComponent() {
    const [user, setUser] = useState<LastUser | null>(() => lastUser() ?? null);
    const { dark, toggle } = useDarkModeContext();
    const { logout } = useAuth();
    const { preferences } = usePreferences();
    const groups = visibleGroups(preferences);

    useEffect(() => {
        getMe().then(setUser).catch(() => null);
    }, []);

    return (
        <aside className="sidebar">
            <NavLink to="/dashboard" className="sidebar-logo">
                <img src="/media/bloom_logo.png" alt="Bloom" width={523} height={142}/>
            </NavLink>

            {groups.map((g, i) => (
                <div key={g.title ?? i} className="sidebar-group" role="group" aria-labelledby={g.title ? `nav-${g.title}` : undefined}>
                    {g.title && <span className="sidebar-section-label" id={`nav-${g.title}`}>{t(g.title)}</span>}
                    {g.pages.map(p => (
                        <NavLink key={p.to} to={p.to} className={navClass} onPointerEnter={() => prefetchRoute(p.to)} onFocus={() => prefetchRoute(p.to)}>
                            {({ isActive }) => <><p.icon size={16} filled={isActive} /> <span className="ui-label">{t(p.label)}</span></>}
                        </NavLink>
                    ))}
                </div>
            ))}

            <div className="sidebar-user">
                <NavLink to="/profile" className={navClass} title={t("Profile and settings")} onPointerEnter={() => prefetchRoute("/profile")} onFocus={() => prefetchRoute("/profile")}>
                    <UserRound size={14} aria-hidden />
                    <span className="sidebar-username">{user ? user.username || t("Profile") : <Skeleton width="6rem" height="0.75rem" />}</span>
                </NavLink>
                <div className="sidebar-user-actions">
                    <button type="button" className="sidebar-theme-toggle" onClick={toggle} aria-label={dark ? t("Switch to light mode") : t("Switch to dark mode")} title={dark ? t("Light mode") : t("Dark mode")}>
                        {dark ? <Sun size={18} /> : <Moon size={18} />}
                    </button>
                    <button type="button" className="sidebar-logout" onClick={logout} aria-label={t("Log out")} title={t("Log out")}>
                        <LogOut size={18} />
                    </button>
                </div>
            </div>
        </aside>
    );
}

export default SidebarComponent;
