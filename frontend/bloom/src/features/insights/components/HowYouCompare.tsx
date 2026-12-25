import { Link } from "react-router-dom";
import InfoHint from "../../../components/general/InfoHint.tsx";
import Card from "../../../components/ui/Card.tsx";
import CardHeader from "../../../components/ui/CardHeader.tsx";
import { useFeature } from "../../../context/PreferencesContext.tsx";
import { t } from "../../../i18n/index.ts";
import { getMe, peekMe } from "../../auth/api.ts";
import { localToday } from "../../body/api.ts";
import { shiftDate } from "../../food/timeline.ts";
import { getHealth } from "../../health/api.ts";
import { getLogs } from "../../logbook/api.ts";
import { getVo2MaxEstimate } from "../api.ts";
import { CARD_FOOTER, CARD_TITLE, DAYS, stepsLine, strengthLine, strengthMinutesAWeek, vo2Line } from "../comparison.ts";
import { useLoad } from "../metric/useLoad.ts";

/** Where you stand against large studies (#326). Only mounted with the setting on, so off asks for nothing. */
export default function HowYouCompare() {
    const cardio = useFeature("cardio"), health = useFeature("healthData"), methods = useFeature("trainingScience");
    const today = localToday();
    const me = useLoad("peer-profile", getMe, peekMe).data;
    // 90 days, as far back as the VO2 max tile looks: a watch updates it rarely.
    const data = useLoad(health ? `peer-health:${today}` : null, () => getHealth(shiftDate(today, -89), today));
    const estimate = useLoad(cardio ? `peer-vo2:${today}` : null, () => getVo2MaxEstimate(today));
    const logs = useLoad(`peer-logs:${today}`, getLogs).data;

    const healthReady = !health || !data.loading;
    const watch = data.data?.heart.filter(h => h.vo2Max != null).sort((a, b) => a.date.localeCompare(b.date)).at(-1)?.vo2Max;
    // Today is still being counted: the 4 weeks end yesterday.
    const from = shiftDate(today, -DAYS);
    const lines = [
        cardio && me && healthReady && !estimate.loading && vo2Line(watch ?? estimate.data?.estimate?.value, me.sex, me.birthDate),
        health && me && data.data && stepsLine(data.data.activity.filter(a => a.date >= from && a.date < today).map(a => a.steps), me.birthDate),
        logs && strengthLine(strengthMinutesAWeek(logs)),
    ].filter(l => !!l);
    if (!lines.length) return null;

    return (
        <Card as="section" className="peer-card" aria-label={CARD_TITLE()}>
            <CardHeader title={CARD_TITLE()} info={
                <InfoHint help size={14} title={CARD_TITLE()} label={t("How it's worked out")}>
                    <p>{CARD_FOOTER()}</p>
                    {lines.map(l => l.note && <p key={l.key}><b>{l.label}</b>{" "}{l.note}</p>)}
                    {methods && <p><Link to="/methods#peer-norms" className="widget-link">{t("Sources")}</Link></p>}
                </InfoHint>
            } />
            {lines.map(l => (
                <div key={l.key} className="peer-line">
                    <h3>{l.label}{l.value && <b>{l.value}</b>}</h3>
                    <p>{l.text}</p>
                </div>
            ))}
        </Card>
    );
}
