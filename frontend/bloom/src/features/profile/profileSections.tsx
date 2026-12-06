/* eslint-disable react-refresh/only-export-components */
import { type ReactNode, forwardRef, createElement as h } from "react";
import { type LucideIcon } from "lucide-react";
import { useTranslations } from "../../context/TranslationsContext.tsx";
import { UserRound, Scale, HeartPulse, Link2, KeySquare, Database, Rows3, ToggleRight, MessageSquareText, ShieldCheck } from "lucide-react";

export const SECTIONS = [
    { id: "account" as const, label: "Account", icon: UserRound },
    { id: "body" as const, label: "Body", icon: Scale },
    { id: "zones" as const, label: "Heart-rate zones", icon: HeartPulse },
    { id: "apps" as const, label: "Connected apps", icon: Link2 },
    { id: "tokens" as const, label: "Access tokens", icon: KeySquare },
    { id: "features" as const, label: "Features", icon: ToggleRight },
    { id: "feedback" as const, label: "Feedback & prompts", icon: MessageSquareText },
    { id: "privacy" as const, label: "Privacy", icon: ShieldCheck },
    { id: "training" as const, label: "Logbook & gear", icon: Rows3 },
    { id: "data" as const, label: "Your data", icon: Database },
] as const;
export type SectionId = (typeof SECTIONS)[number]["id"];

export const sectionPath = (id: SectionId) => id === "account" ? "/profile" : `/profile/${id}`;

/** Scroll-to-top section header with icon. */
const SectionHeader = forwardRef<HTMLDivElement, { id: string; icon?: LucideIcon; children?: ReactNode }>(function SectionHeader({ id, icon, children, ...props }, ref) {
    const t = useTranslations();
    const label = id.charAt(0).toUpperCase() + id.slice(1);
    return (
        <div className="profile-section-header" ref={ref} {...props}>
            <div className="profile-section-head">
                <h2 className="profile-section-title">{t(id) || label}</h2>
                {children}
            </div>
            {icon ? h(icon, { size: 18, "aria-hidden": true }) : null}
        </div>
    );
});

export { SectionHeader };
