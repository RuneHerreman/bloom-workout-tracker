import type { MouseEvent, ReactNode } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { cameFrom } from "../useScrollMemory.ts";
import { ChevronLeft, Info } from "../icons/index.tsx";
import "./ui.css";
import { useBelow } from "../../hooks/useBelow.ts";
import {t} from "../../i18n/index.ts";

interface Shortcut {
    keys: string;
    label: string;
}

export interface PageHeaderProps {
    title: string;
    /** Sentence-case context under the title (today's date, a count). */
    subtitle?: string;
    /** A back button left of the title: `label` names where it goes ("Insights" gives "Back to Insights"). `onClick` can take over from the link, e.g. to step back in history. */
    back?: { to: string; label: string; state?: unknown; onClick?: (e: MouseEvent<HTMLAnchorElement>) => void };
    actions?: ReactNode;
    shortcuts?: Shortcut[];
}

/** The page's title with an optional back button on its left, a subtitle, and actions on the right. */
function PageHeader({ title, subtitle, back, actions, shortcuts }: PageHeaderProps) {
    const { key } = useLocation();
    const navigate = useNavigate();
    const phone = useBelow("md");
    // Opened from the page this goes back to: step back, so that page is as you left it (scrolled, filtered).
    const goBack = (e: MouseEvent<HTMLAnchorElement>) => {
        if (back?.onClick) return back.onClick(e);
        if (back && cameFrom(key, back.to)) { e.preventDefault(); navigate(-1); }
    };
    return (
        <header className="page-header">
            <div className="page-header-main">
                {back && (
                    <Link to={back.to} state={back.state} onClick={goBack} className="ui-back" aria-label={t("Back to {label}", { label: back.label })}>
                        <ChevronLeft size={22} aria-hidden />
                    </Link>
                )}
                <div className="page-header-titles">
                    <h1 className="header-title">{title}</h1>
                    {subtitle && <p className="header-subtitle">{subtitle}</p>}
                </div>
            </div>
            <div className="page-header-right">
                {/* Keyboard shortcuts: nothing to show on a phone. */}
                {shortcuts && !phone && (
                    <div className="shortcuts-info tooltip-anchor">
                        <Info size={15} />
                        <div className="tooltip">
                            {shortcuts.map(s => (
                                <div key={s.keys} className="shortcut-row">
                                    <kbd>{s.keys}</kbd>
                                    <span>{s.label}</span>
                                </div>
                            ))}
                        </div>
                    </div>
                )}
                {actions}
            </div>
        </header>
    );
}

export default PageHeader;
