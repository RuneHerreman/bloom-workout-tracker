import { Link } from "react-router-dom";
import Card from "../../../components/ui/Card.tsx";
import CardHeader from "../../../components/ui/CardHeader.tsx";
import { useFeature } from "../../../context/PreferencesContext.tsx";
import { formatClock } from "../../activity/activityData.ts";
import { dayLabel, fmt } from "../pages/shared.ts";
import type { Vo2MaxEstimate } from "../api.ts";
import {t} from "../../../i18n/index.ts";

/** VO2 max from the best run of the last 90 days, shown only when no watch value exists. */
function Vo2EstimateCard({ estimate }: { estimate: Vo2MaxEstimate }) {
    // The methods page belongs to Training science.
    const methods = useFeature("trainingScience");
    return (
        <Card as="section" className="metric-panel vo2-estimate" aria-label={t("VO2 max estimate")}>
            <CardHeader title={t("Estimate from a run")} />
            <p className="vo2-estimate-value"><b>{fmt(estimate.value, 1)}</b>{" "}{t("ml/kg/min")}</p>
            <p>{t("From your {label} in {value} on {value2}.", { label: estimate.label, value: formatClock(estimate.durationS), value2: dayLabel(estimate.date) })}{" "}<Link to={`/logbook/${estimate.workoutId}`}>{t("View the run")}</Link></p>
            <p className="vo2-estimate-note">
                {t("It assumes you ran close to all-out, so easy runs read low and downhill runs read high. It's your highest from the last 90 days.")}
                {methods && <> <Link to="/methods#vo2max">{t("How it's worked out")}</Link></>}
            </p>
        </Card>
    );
}

export default Vo2EstimateCard;
