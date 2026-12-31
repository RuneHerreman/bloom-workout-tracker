import { localToday } from "../body/api.ts";
import { daySpans, NO_SPANS, type DaySpans } from "../sick-days/sickSpans.ts";
import { useInjuries } from "./api.ts";
import { t } from "../../i18n/index.ts";

/** The days an injury had this exercise on its list, for the row above its graphs; nothing for any other graph. */
export function useInjurySpans(exerciseId: string | null | undefined, from: string | undefined, to: string | undefined): DaySpans {
    const injuries = useInjuries();
    const today = localToday();
    if (!exerciseId || !from || !to) return NO_SPANS;
    return daySpans(injuries.filter(i => i.avoid.includes(exerciseId)), from, to < today ? to : today,
        { kind: "injured", name: t("Injured"), href: "/profile/body#sick-days", say: days => t("Injured: {days}.", { days }) });
}
