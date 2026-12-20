import SectionHeader from "../../components/ui/SectionHeader.tsx";
import { t } from "../../i18n/index.ts";

/** #324 on /methods. Its words are checked by unusualNightsText.test.ts. */
function UnusualNightsSection() {
    return (
        <section id="unusual-nights">
            <SectionHeader title={t("Unusual nights")} />
            <p>{t("Bloom looks at three things your watch or ring measures overnight: resting heart rate, breathing rate and skin temperature. When at least two are far above your own normal, two nights in a row, the Today card says so. It doesn't say why, and it doesn't count towards readiness.")}</p>
            <ul>
                <li><b>{t("Far above:")}</b>{" "}{t("more than 2 robust standard deviations above the median of the 60 nights before. Very steady numbers get a smallest spread, so a tiny change never counts.")}</li>
                <li><b>{t("It needs 30 nights")}</b>{" "}{t("of a signal before it counts, and at least two signals. A new app or watch starts that signal over.")}</li>
                <li><b>{t("False alarms:")}</b>{" "}{t("in simulations of people whose numbers only vary by chance, the notice appeared about once in 50 years when signals and nights are independent, and about once a year when they move together. Real nights are more like the second, so now and then it means nothing.")}</li>
                <li><b>{t("Off by default.")}</b>{" "}{t("Turn it on or off under Settings, Feedback.")}</li>
            </ul>
        </section>
    );
}

export default UnusualNightsSection;
