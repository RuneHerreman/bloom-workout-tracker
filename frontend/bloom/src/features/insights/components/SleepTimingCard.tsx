import { useFeature, usePreferences } from "../../../context/PreferencesContext.tsx";
import Card from "../../../components/ui/Card.tsx";
import CardHeader from "../../../components/ui/CardHeader.tsx";
import StatGrid from "../../../components/ui/StatGrid.tsx";
import Sparkline from "../../../components/viz/Sparkline.tsx";
import MethodHint from "../../methods/MethodHint.tsx";
import { localToday } from "../../body/api.ts";
import { getSleepTiming } from "../../health/api.ts";
import { jetlagNote, jetlagValue, regularityNote } from "../../health/sleepTimingText.ts";
import { useLoad } from "../metric/useLoad.ts";
import { t } from "../../../i18n/index.ts";

/** How regular sleep is and how far free days drift from workdays (#323); nothing at all while Sleep timing is off. */
function SleepTimingCard() {
    const health = useFeature("healthData");
    const on = usePreferences().preferences.feedback.sleepTiming && health;
    const { data } = useLoad(on ? `sleep-timing:${localToday()}` : null, () => getSleepTiming(localToday()));
    if (!on || !data) return null;
    const { regularity: r, socialJetlag: j } = data;
    const trend = r.trend.map(p => p.value).filter((v): v is number => v != null);
    return (
        <Card as="section" className="metric-panel sleep-timing" aria-label={t("Sleep timing")}>
            <CardHeader title={t("Sleep timing")} info={
                <MethodHint to="sleep-timing">
                    {r.sri != null && <p><b>{t("Regularity")}</b>{" "}{regularityNote(r)}</p>}
                    {j.minutes != null && <p><b>{t("Social jetlag")}</b>{" "}{jetlagNote(j)}</p>}
                </MethodHint>
            } />
            <StatGrid stats={[
                {
                    label: t("Regularity"), value: r.sri == null ? "–" : Math.round(r.sri), unit: r.sri == null ? undefined : "/100",
                    note: r.sri == null ? regularityNote(r) : undefined, action: trend.length > 1 ? <Sparkline values={trend} /> : undefined,
                },
                { label: t("Social jetlag"), value: jetlagValue(j), note: j.minutes == null ? jetlagNote(j) : undefined },
            ]} />
        </Card>
    );
}

export default SleepTimingCard;
