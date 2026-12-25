import Card from "../../components/ui/Card.tsx";
import CardHeader from "../../components/ui/CardHeader.tsx";
import { usePreferences } from "../../context/PreferencesContext.tsx";
import { useLoad } from "../insights/metric/useLoad.ts";
import StatGrid from "../../components/ui/StatGrid.tsx";
import MethodLink from "../methods/MethodLink.tsx";
import { getCriticalSpeed } from "./api.ts";
import { csComparison, csDetail, csGap, csNote, paceText } from "./predictionText.ts";
import { t } from "../../i18n/index.ts";

/** Critical speed and D′ from your best efforts (#325); nothing at all when Predictions are off. */
function CriticalSpeed() {
    const { predictions } = usePreferences().preferences.feedback;
    const { data } = useLoad(predictions ? "critical-speed" : null, getCriticalSpeed);
    if (!predictions || !data || (!data.data && !data.gap)) return null;
    const fit = data.data;
    return (
        <Card as="section" className="metric-panel" aria-label={t("Critical speed")}>
            <CardHeader title={t("Critical speed")} />
            {fit
                ? (
                    <>
                        <StatGrid stats={[
                            { label: t("Critical speed"), value: paceText(fit.paceSecondsPerKm), note: csDetail(fit, data.used.length) },
                            { label: t("D′"), value: t("{value} m", { value: fit.dPrimeM }), note: t("what you can run above it") },
                        ]} />
                        <p className="metric-note">{csNote(fit)}</p>
                        {fit.comparisons.map(c => <p key={c.key} className="metric-note">{csComparison(c)}</p>)}
                    </>
                )
                : <p className="metric-note">{csGap(data.gap!)}</p>}
            <MethodLink to="critical-speed" />
        </Card>
    );
}

export default CriticalSpeed;
