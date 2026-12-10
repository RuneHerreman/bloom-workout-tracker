import { NavLink } from "react-router-dom";
import { useEffect, useState } from "react";
import { Moon, Sun, LogOut, LayoutDashboard, LayoutTemplate, BookOpen, Calculator, Dumbbell, TrendingUp, CalendarCheck, Trophy, UserRound, Apple, Target } from "lucide-react";
import "../assets/css/sidebar.css";
import { prefetchRoute } from "../routePrefetch.ts";
import { getMe } from "../features/auth/api.ts";
import type { User } from "../features/auth/api.ts";
import { useDarkModeContext } from "../context/DarkModeContext.tsx";
import { useAuth } from "../context/AuthContext.tsx";
import { useFeature } from "../context/PreferencesContext.tsx";


function navClass({ isActive }: { isActive: boolean }) {
    return `sidebar-item${isActive ? " active" : ""}`;
}

function SidebarComponent() {
    const [user, setUser] = useState<User | null>(null);
    const { dark, toggle } = useDarkModeContext();
    const { logout } = useAuth();
    const leaderboardOn = useFeature("leaderboard");
    const goalsOn = useFeature("goals");
    const nutritionOn = useFeature("nutrition");

    useEffect(() => {
        getMe().then(setUser).catch(() => null);
    }, []);

    return (
        <aside className="sidebar">
            <NavLink to="/dashboard" className="sidebar-logo">
                <img src="/media/bloom_logo.png" alt="Bloom"/>
            </NavLink>

            <NavLink to="/dashboard" className={navClass} onPointerEnter={() => prefetchRoute("/dashboard")} onFocus={() => prefetchRoute("/dashboard")}><LayoutDashboard size={14}/> Dashboard</NavLink>
            <NavLink to="/templates" className={navClass} onPointerEnter={() => prefetchRoute("/templates")} onFocus={() => prefetchRoute("/templates")}><LayoutTemplate size={14}/> Templates</NavLink>
            <NavLink to="/logbook" className={navClass} onPointerEnter={() => prefetchRoute("/logbook")} onFocus={() => prefetchRoute("/logbook")}><BookOpen size={14}/> Log Book</NavLink>
            {nutritionOn && <NavLink to="/food" className={navClass} onPointerEnter={() => prefetchRoute("/food")} onFocus={() => prefetchRoute("/food")}><Apple size={14}/> Food</NavLink>}
            <NavLink to="/insights" className={navClass} onPointerEnter={() => prefetchRoute("/insights")} onFocus={() => prefetchRoute("/insights")}><TrendingUp size={14}/> Insights</NavLink>
            <NavLink to="/review/week" className={navClass} onPointerEnter={() => prefetchRoute("/review/week")} onFocus={() => prefetchRoute("/review/week")}><CalendarCheck size={14}/> Weekly review</NavLink>
            {goalsOn && <NavLink to="/goals" className={navClass} onPointerEnter={() => prefetchRoute("/goals")} onFocus={() => prefetchRoute("/goals")}><Target size={14}/> Goals</NavLink>}
            {leaderboardOn && <NavLink to="/leaderboard" className={navClass} onPointerEnter={() => prefetchRoute("/leaderboard")} onFocus={() => prefetchRoute("/leaderboard")}><Trophy size={14}/> Leaderboard</NavLink>}

            <span className="sidebar-section-label">Tools</span>
            <NavLink to="/tools/macro-calculator" className={navClass} onPointerEnter={() => prefetchRoute("/tools/macro-calculator")} onFocus={() => prefetchRoute("/tools/macro-calculator")}><Calculator size={14}/> Macro Calculator</NavLink>
            <NavLink to="/tools/one-rep-max" className={navClass} onPointerEnter={() => prefetchRoute("/tools/one-rep-max")} onFocus={() => prefetchRoute("/tools/one-rep-max")}><Dumbbell size={14}/> 1RM Calculator</NavLink>

            <div className="sidebar-user">
                <NavLink to="/profile" className={navClass} title="Profile and settings" onPointerEnter={() => prefetchRoute("/profile")} onFocus={() => prefetchRoute("/profile")}>
                    <UserRound size={14} aria-hidden />
                    <span className="sidebar-username">{user?.username ?? "—"}</span>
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
