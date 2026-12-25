import { Link } from "react-router-dom";
import InfoHint from "../../components/general/InfoHint.tsx";
import { t } from "../../i18n/index.ts";

/**
 * A "?" behind a change: whether it's bigger than the person's day-to-day noise (#327), only for who asks. `clear` is what
 * the server worked out: null or undefined means there is nothing to say (Insights off, or too few readings).
 */
function ChangeNoiseHint({ clear }: { clear: boolean | null | undefined }) {
    if (clear === null || clear === undefined) return null;
    return (
        <InfoHint help size={14} title={t("Normal range")} label={t("How do we know?")}>
            <p>{clear ? t("Bigger than your usual day-to-day swings.") : t("Within your usual day-to-day swings.")}</p>
            <Link to="/methods#change-noise">{t("How we work this out")}</Link>
        </InfoHint>
    );
}

export default ChangeNoiseHint;
