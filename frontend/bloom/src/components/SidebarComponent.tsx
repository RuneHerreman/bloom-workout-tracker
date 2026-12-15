import { NavLink } from "react-router-dom";
import { useEffect, useState } from "react";
import { Moon, Sun, LogOut, UserRound } from "lucide-react";
import { visibleGroups } from "./navigation.ts";
import "../assets/css/sidebar.css";
import { prefetchRoute } from "../routePrefetch.ts";
import { getMe, lastUser, type LastUser } from "../features/auth/api.ts";
import { useDarkModeContext } from "../context/DarkModeContext.tsx";
import { useAuth } from "../context/AuthContext.tsx";
import Skeleton from "./general/Skeleton.tsx";
import { usePreferences } from "../context/PreferencesContext.tsx";


function navClass({ isActive }: { isActive: boolean }) {
    return `sidebar-item${isActive ? " active" : ""}`;
}

function SidebarComponent() {
    const [user, setUser] = useState<LastUser | null>(() => lastUser() ?? null);
    const { dark, toggle } = useDarkModeContext();
    const { logout } = useAuth();
    const { preferences } = usePreferences();
    const groups = visibleGroups(m => preferences.modules[m]);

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
                    {g.title && <span className="sidebar-section-label" id={`nav-${g.title}`}>{g.title}</span>}
                    {g.pages.map(p => (
                        <NavLink key={p.to} to={p.to} className={navClass} onPointerEnter={() => prefetchRoute(p.to)} onFocus={() => prefetchRoute(p.to)}>
                            <p.icon size={16} aria-hidden /> {p.label}
                        </NavLink>
                    ))}
                </div>
            ))}

            <div className="sidebar-user">
                <NavLink to="/profile" className={navClass} title="Profile and settings" onPointerEnter={() => prefetchRoute("/profile")} onFocus={() => prefetchRoute("/profile")}>
                    <UserRound size={14} aria-hidden />
                    <span className="sidebar-username">{user?.username ?? <Skeleton width="6rem" height="0.75rem" />}</span>
                </NavLink>
                <div className="sidebar-user-actions">
                    <button type="button" className="sidebar-theme-toggle" onClick={toggle} aria-label={dark ? "Switch to light mode" : "Switch to dark mode"} title={dark ? "Light mode" : "Dark mode"}>
                        {dark ? <Sun size={18} /> : <Moon size={18} />}
                    </button>
                    <button type="button" className="sidebar-logout" onClick={logout} aria-label="Log out" title="Log out">
                        <LogOut size={18} />
                    </button>
                </div>
            </div>
        </aside>
    );
}

export default SidebarComponent;
