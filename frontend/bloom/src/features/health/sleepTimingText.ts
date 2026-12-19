import { formatMinutes } from "../review/format.ts";
import type { SleepRegularity, SocialJetlag } from "./api.ts";
import { t, tn } from "../../i18n/index.ts";

// Sleep timing in words (#323): pure, so tested (sleepTimingText.test.ts).

/** Minutes after midnight as a clock time: 190 → "03:10". */
export const clockText = (minutes: number) =>
    `${String(Math.floor(minutes / 60) % 24).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

/** Under the regularity score: what it is against, or what is missing. */
export function regularityNote(r: SleepRegularity): string {
    if (r.sri != null) {
        const mean = r.mean60 == null ? "" : ` ${t("Your own mean over 60 days is {value}.", { value: Math.round(r.mean60) })}`;
        return `${tn(r.nights, "Over {count} night of the last 14.", "Over {count} nights of the last 14.")}${mean}`;
    }
    return r.gap === "GapInNights"
        ? t("More than 2 nights in a row are missing from the last 14, so there's no score yet.")
        : tn(r.nightsNeeded, "{count} more night of sleep data in the last 14 days gives a score.", "{count} more nights of sleep data in the last 14 days give a score.");
}

/** How far free days drift: "1 h 20 m", or "none" under a minute. */
export const jetlagValue = (j: SocialJetlag) => j.minutes == null ? "–" : j.minutes === 0 ? t("None") : formatMinutes(j.minutes);

/** Under the social jetlag: the two mid-sleeps, or what is missing. */
export function jetlagNote(j: SocialJetlag): string {
    return j.minutes != null && j.workdayMid != null && j.freeDayMid != null
        ? t("Mid-sleep {value} on workdays, {value2} on free days (Saturday and Sunday).", { value: clockText(j.workdayMid), value2: clockText(j.freeDayMid) })
        : t("Needs 3 workday and 2 weekend nights in the last 4 weeks. You have {value} and {value2}.", { value: j.workdayNights, value2: j.freeNights });
}
