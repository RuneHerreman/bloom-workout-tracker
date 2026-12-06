import { NavLink, useLocation } from "react-router-dom";
import { UserRound } from "lucide-react";
import { SECTIONS, sectionPath } from "./profileSections.tsx";

interface ProfileRailProps {
    section: string;
    fullName: string;
    username: string;
    email: string | null | undefined;
    cardio: boolean;
    navRef: React.RefObject<HTMLElement | null>;
}

function ProfileRail({ section, fullName, username, email, cardio, navRef }: ProfileRailProps) {
    const location = useLocation();
    const search = new URLSearchParams(location.search);
    const activeSection = section || (search.has("strava") || search.has("google-health") ? "apps" : "account");

    return (
        <aside className="profile-rail">
            <div className="profile-card profile-id">
                <span className="profile-avatar" aria-hidden><UserRound size={22} /></span>
                <div className="profile-id-text">
                    <strong>{fullName || username}</strong>
                    <span>@{username}</span>
                    <span>{email}</span>
                </div>
            </div>
            <nav className="profile-nav" aria-label="Profile sections" ref={navRef}>
                {SECTIONS.filter(s => s.id !== "zones" || cardio || activeSection === "zones").map(s => (
                    <NavLink
                        key={s.id}
                        to={sectionPath(s.id)}
                        end
                        replace
                        className={() => `profile-nav-item${activeSection === s.id ? " active" : ""}`}
                        aria-current={activeSection === s.id ? "page" : undefined}
                    >
                        <s.icon size={18} aria-hidden />
                        {s.label}
                    </NavLink>
                ))}
            </nav>
        </aside>
    );
}

export default ProfileRail;
