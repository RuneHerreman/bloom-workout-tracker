import { Trophy } from "../icons/index.tsx";
import { usePreferences } from "../../context/PreferencesContext.tsx";
import "../../assets/css/best-efforts.css";
import {t} from "../../i18n/index.ts";

/** "PR" pill for a personal record. Shown only while Feedback → PR celebrations is on (the record itself is kept either way). */
function PrBadge() {
    const { preferences } = usePreferences();
    if (!preferences.feedback.prCelebrations) return null;
    return (
        <span className="pr-badge" data-testid="pr-badge">
            <Trophy size={12} aria-hidden />
            {t("PR")}
        </span>
    );
}

export default PrBadge;
