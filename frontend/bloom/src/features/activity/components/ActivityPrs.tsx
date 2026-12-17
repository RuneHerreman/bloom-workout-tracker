import PrBadge from "../../../components/general/PrBadge.tsx";
import { usePreferences } from "../../../context/PreferencesContext.tsx";
import type { BestEffort } from "../bestEfforts.ts";
import "../../../assets/css/best-efforts.css";
import {t} from "../../../i18n/index.ts";

/** One line above the summary when this activity set personal records. Nothing when it set none or PR celebrations are off. */
function ActivityPrs({ efforts }: { efforts: BestEffort[] | null }) {
    const celebrate = usePreferences().preferences.feedback.prCelebrations;
    const prs = (efforts ?? []).filter(e => e.isPr);
    if (!celebrate || prs.length === 0) return null;
    return (
        <p className="activity-prs" data-testid="activity-prs">
            <PrBadge />
            <span>{prs.length > 1 ? t("New personal records") : t("New personal record")}: {prs.map(e => e.label).join(", ")}</span>
        </p>
    );
}

export default ActivityPrs;
