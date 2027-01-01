import { NavLink } from "react-router-dom";
import { useEffect, useRef, useState, type ReactElement } from "react";
import { Moon, Sun, LogOut, Settings2, SidebarClose, SidebarOpen } from "./icons/index.tsx";
import { visibleGroups } from "./navigation.ts";
import { useSidebarCollapsed } from "./useSidebarCollapsed.ts";
import Button from "./ui/Button.tsx";
import Tooltip from "./ui/Tooltip.tsx";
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
    const { collapsed, toggle: toggleSize } = useSidebarCollapsed();
    // Folded, the button gets a tooltip around it and is drawn anew: the keyboard stays on it.
    const fold = useRef<HTMLButtonElement>(null);
    function switchSize() {
        toggleSize();
        requestAnimationFrame(() => fold.current?.focus());
    }

    useEffect(() => {
        getMe().then(setUser).catch(() => null);
    }, []);

    const label = (text: string, className = "ui-label") => <span className={collapsed ? "sr-only" : className}>{text}</span>;
    /** Only an icon to go by: its name shows beside it. */
    const named = (text: string, link: ReactElement<Record<string, unknown>>) => collapsed ? <Tooltip key={text} text={text} side="right">{link}</Tooltip> : link;
    const name = user ? user.username || t("Profile") : null;
    const side = collapsed ? "right" : "top";

    return (
        <aside className={`sidebar${collapsed ? " collapsed" : ""}`}>
            <NavLink to="/dashboard" className="sidebar-logo">
                {collapsed
                        ? <img key="flower" src={`/media/bloom_bullet${dark ? "_dark" : ""}.svg`} alt="Bloom" width={175} height={171} />
                        : <img key="name" src={`/media/bloom_logo${dark ? "_dark" : ""}.png`} alt="Bloom" width={523} height={142} />}
            </NavLink>

            {groups.map((g, i) => (
                <div key={g.title ?? "top"} className="sidebar-group" role="group" aria-labelledby={g.title && `nav-${i}`}>
                    {g.title && <span className={collapsed ? "sr-only" : "sidebar-section-label"} id={`nav-${i}`}>{t(g.title)}</span>}
                    {g.pages.map(p => named(t(p.label),
                        <NavLink key={p.to} to={p.to} className={navClass} onPointerEnter={() => prefetchRoute(p.to)} onFocus={() => prefetchRoute(p.to)}>
                            {({ isActive }) => <><p.icon size={collapsed ? 18 : 16} filled={isActive} /> {label(t(p.label))}</>}
                        </NavLink>,
                    ))}
                </div>
            ))}

            {/* First of what sits at the bottom, away from log out: last, it was taken for it. */}
            <div className="sidebar-fold">
                {named(t("Expand the sidebar"),
                    <button ref={fold} type="button" className="nav-item sidebar-toggle" onClick={switchSize}>
                        {collapsed ? <SidebarOpen size={18} aria-hidden /> : <SidebarClose size={16} aria-hidden />} {label(collapsed ? t("Expand the sidebar") : t("Collapse"))}
                    </button>)}
            </div>
            <div className="sidebar-user">
                {named(t("Profile and settings"),
                    <NavLink to="/profile" className={navClass} title={collapsed ? undefined : name ?? undefined} onPointerEnter={() => prefetchRoute("/profile")} onFocus={() => prefetchRoute("/profile")}>
                        {({ isActive }) => <>
                            <Settings2 size={collapsed ? 18 : 16} filled={isActive} aria-hidden />
                            {name ? label(name, "sidebar-username") : !collapsed && <span className="sidebar-username"><Skeleton width="4rem" height="0.75rem" /></span>}
                            <span className="sr-only">{t("Profile and settings")}</span>
                        </>}
                    </NavLink>)}
                <Button variant="ghost" iconOnly icon={dark ? <Sun size={18} aria-hidden /> : <Moon size={18} aria-hidden />} label={dark ? t("Switch to light mode") : t("Switch to dark mode")} tipSide={side} onClick={toggle} />
                <Button variant="danger-ghost" iconOnly icon={<LogOut size={18} aria-hidden />} label={t("Log out")} tipSide={side} onClick={logout} />
            </div>
        </aside>
    );
}

export default SidebarComponent;
