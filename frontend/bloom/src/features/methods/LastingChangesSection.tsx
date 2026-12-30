import SectionHeader from "../../components/ui/SectionHeader.tsx";
import { t } from "../../i18n/index.ts";

/** #397 on /methods. The numbers are kept true by LastingChangesTests.cs, the words by lastingChange.test.ts. */
function LastingChangesSection() {
    return (
        <section id="lasting-changes">
            <SectionHeader title={t("Lasting changes")} />
            <p>{t("The graphs of resting heart rate, HRV, sleep, breathing rate and steps mark the latest day on which your number moved to another level and stayed there. Bloom compares up to 60 days before each day with up to 60 days from it on.")}</p>
            <ul>
                <li><b>{t("Big enough:")}</b>{" "}{t("the two averages differ by at least your usual day-to-day spread, and by 5 standard errors. Days that resemble the day before count for less.")}</li>
                <li><b>{t("A jump, not a slope:")}</b>{" "}{t("it has to stand out next to a straight line through both sides, so a slow drift isn't marked.")}</li>
                <li><b>{t("Still there:")}</b>{" "}{t("at least 14 days of readings on each side. After a bad week that passes, nothing is marked.")}</li>
                <li><b>{t("Left out:")}</b>{" "}{t("sick days. Every app or watch is compared with itself only, so a new one never counts as a change.")}</li>
                <li><b>{t("False alarms:")}</b>{" "}{t("in simulations of people whose level never jumped, less than one mark in 10 years for most, one in 5 years when days resemble each other a lot, and at most one in 2 years with a strong drift or strong seasons.")}</li>
                <li><b>{t("What it misses:")}</b>{" "}{t("a change of twice the daily spread is found for about 4 in 10 people after three weeks and 6 in 10 after six; three times the spread for 9 in 10. The day can be a few days off.")}</li>
            </ul>
        </section>
    );
}

export default LastingChangesSection;
