import { Link } from "react-router-dom";
import Badge from "../../components/ui/Badge.tsx";
import { t } from "../../i18n/index.ts";
import "./insights.css";

/**
 * Says whether a change is bigger than the person's day-to-day noise (#327). `clear` is what the server worked out:
 * null or undefined means there is nothing to say (Insights off, or too few readings), so nothing shows.
 */
function ChangeNoiseTag({ clear }: { clear: boolean | null | undefined }) {
    if (clear === null || clear === undefined) return null;
    return (
        <span className="change-noise" data-testid="change-noise">
            <Badge tone={clear ? "accent" : undefined}>{clear ? t("a clear change") : t("within your normal range")}</Badge>
            <Link className="change-noise-link" to="/methods#change-noise">{t("How do we know?")}</Link>
        </span>
    );
}

export default ChangeNoiseTag;
