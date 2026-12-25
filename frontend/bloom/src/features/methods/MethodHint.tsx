import type { ReactNode } from "react";
import InfoHint from "../../components/general/InfoHint.tsx";
import { useFeature } from "../../context/PreferencesContext.tsx";
import MethodLink, { type MethodAnchor } from "./MethodLink.tsx";
import { t } from "../../i18n/index.ts";

/**
 * A "?" behind a title or a number: how it was worked out and how far to trust it, for who asks, instead of a line of
 * text under every card. Nothing when there is nothing to say and the methods page is off.
 */
function MethodHint({ to, title, label = t("How it's worked out"), children }: { to: MethodAnchor; title?: string; label?: string; children?: ReactNode }) {
    const methods = useFeature("trainingScience");
    if (!children && !methods) return null;
    return <InfoHint help size={14} title={title} label={label}>{children}<MethodLink to={to} /></InfoHint>;
}

export default MethodHint;
