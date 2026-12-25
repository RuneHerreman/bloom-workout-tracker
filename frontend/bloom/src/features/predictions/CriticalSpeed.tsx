import Card from "../../components/ui/Card.tsx";
import CardHeader from "../../components/ui/CardHeader.tsx";
import { usePreferences } from "../../context/PreferencesContext.tsx";
import { useLoad } from "../insights/metric/useLoad.ts";
import StatGrid from "../../components/ui/StatGrid.tsx";
import MethodHint from "../methods/MethodHint.tsx";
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
            <CardHeader title={t("Critical speed")} info={
                <MethodHint to="critical-speed">
                    {fit && <>
                        <p>{csDetail(fit, data.used.length)}. {csNote(fit)}</p>
                        <p><b>{t("D′")}</b>{" "}{t("what you can run above it")}</p>
                        {fit.comparisons.map(c => <p key={c.key}>{csComparison(c)}</p>)}
                    </>}
                </MethodHint>
            } />
            {fit
                ? (
                    <StatGrid stats={[
                            { label: t("Critical speed"), value: paceText(fit.paceSecondsPerKm), note: fit.provisional || fit.stdErrPct == null ? t("Provisional") : undefined },
                            { label: t("D′"), value: t("{value} m", { value: fit.dPrimeM }) },
                        ]} />
                )
                : <p className="metric-note">{csGap(data.gap!)}</p>}
        </Card>
    );
}

export default CriticalSpeed;
