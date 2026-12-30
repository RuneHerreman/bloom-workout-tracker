import { NavLink } from "react-router-dom";
import { UserRound } from "../../components/icons/index.tsx";
import { SECTIONS, sectionPath, type SectionId } from "./profileSections.tsx";
import { t } from "../../i18n/index.ts";

interface ProfileRailProps {
    section: SectionId;
    fullName: string;
    username: string;
    email: string;
    navRef: React.RefObject<HTMLElement | null>;
}

/** Who you are, then the sections: a list on the left on wide screens, a sideways row of tabs on phones. */
function ProfileRail({ section, fullName, username, email, navRef }: ProfileRailProps) {
    return (
        <aside className="profile-rail">
            <div className="profile-id">
                <span className="profile-avatar" aria-hidden><UserRound size={18} /></span>
                <div className="profile-id-text">
                    <strong>{fullName || username || email}</strong>
                    {username && <span>@{username}</span>}
                </div>
            </div>
            <nav className="profile-nav" aria-label={t("Profile sections")} ref={navRef}>
                {SECTIONS.map(s => (
                    <NavLink key={s.id} to={sectionPath(s.id)} end replace
                        className={() => `nav-item profile-nav-item${section === s.id ? " active" : ""}`}
                        aria-current={section === s.id ? "page" : undefined}>
                        <s.icon size={16} aria-hidden />
                        <span className="ui-label">{t(s.label)}</span>
                    </NavLink>
                ))}
            </nav>
        </aside>
    );
}

export default ProfileRail;
