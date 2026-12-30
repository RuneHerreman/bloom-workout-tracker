import type { ActivitySpan } from "../../components/charts/ActivityRow.tsx";
import { formatEntryDate, localToday } from "../body/api.ts";
import { shiftDate } from "../food/timeline.ts";
import { toMs, windowLabel } from "../insights/range.ts";
import { useSickPeriods } from "./api.ts";
import { sickBetween, type Period } from "./sickDays.ts";
import { t } from "../../i18n/index.ts";

export interface DaySpans {
    /** For the row above a chart over dates: from the start of a period's first day to the end of its last, in its points' `t`. */
    spans: ActivitySpan[];
    /** The same in words, for who can't see them: "Sick: 3 – 7 Dec, 20 Dec."; empty without any. */
    label: string;
}

export const NO_SPANS: DaySpans = { spans: [], label: "" };

/** The days of these periods between two dates, for the row above a chart. */
export function daySpans(periods: readonly Period[], from: string, to: string,
    as: { kind: "sick" | "injured"; name: string; href: string; say: (days: string) => string }): DaySpans {
    const shown = periods.filter(p => sickBetween([p], from, to)).sort((a, b) => a.start.localeCompare(b.start))
        .map(p => ({ start: p.start > from ? p.start : from, end: p.end !== null && p.end < to ? p.end : to }))
        .map(p => ({ ...p, days: p.start === p.end ? formatEntryDate(p.start) : windowLabel(p.start, p.end) }));
    return {
        spans: shown.map((p, i) => ({ key: `${as.kind}-${i}`, kind: as.kind, start: toMs(p.start), end: toMs(shiftDate(p.end, 1)), label: `${as.name}, ${p.days}`, href: as.href })),
        label: shown.length === 0 ? "" : as.say(shown.map(p => p.days).join(", ")),
    };
}

export function useSickSpans(from: string | undefined, to: string | undefined): DaySpans {
    const periods = useSickPeriods();
    const today = localToday();
    // Days to come aren't sick days yet.
    return from && to ? daySpans(periods, from, to < today ? to : today,
        { kind: "sick", name: t("Sick"), href: "/profile/body#sick-days", say: days => t("Sick: {days}.", { days }) }) : NO_SPANS;
}
