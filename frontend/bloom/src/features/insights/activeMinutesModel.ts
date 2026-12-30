import type { ReactNode } from "react";
import type { ActiveMinutesDayData, GetActiveMinutesOutput } from "../health/api.ts";
import { shiftDate } from "../food/timeline.ts";
import type { MetricModel } from "./metric/model.ts";
import { avg, dayLabel, fmt, toPoints } from "./pages/shared.ts";
import { bucketize, bucketLabel, bucketStart, nextBucket, type Bucket } from "./range.ts";
import { t } from "../../i18n/index.ts";

/** What the WHO advises adults per week, in moderate minutes; a vigorous one counts as two. */
export const WHO_MINUTES = { from: 150, to: 300 };

const sum = (vs: number[]) => vs.reduce((a, b) => a + b, 0);
const minutes = (v: number) => t("{value} min", { value: fmt(v) });
/** Totals that can run into hours, and that nobody holds against the 150. */
const long = (v: number) => (v < 60 ? minutes(v) : `${Math.floor(v / 60)}h ${String(Math.round(v % 60)).padStart(2, "0")}m`);

/**
 * Active minutes as the WHO counts them, against its range: a bar is a day, a week, or a month's average week, so the
 * range means the same on every bar it is drawn behind. Days without a reading are left out, never zero.
 */
export function activeMinutesModel(data: GetActiveMinutesOutput, o: {
    /** The period; `from` is null for everything there is. */
    from: string | null; today: string; bucket: Bucket;
    /** What the shaded range is and where it comes from. */
    rangeNote: ReactNode;
}): MetricModel {
    const first = data.days[0]?.date ?? o.today;
    // A week is a total here, so the first one has to be whole.
    const from = o.bucket === "Week" ? bucketStart(o.from ?? first, "Week") : o.from ?? first;
    const inPeriod = (d: { date: string }) => d.date >= from && d.date <= o.today;
    const days = data.days.filter(inPeriod), logged = data.logged.filter(inPeriod);
    const split = days.some(d => (d.vigorous ?? 0) > 0);

    const total = o.bucket === "Month" ? (vs: number[]) => (sum(vs) / vs.length) * 7 : sum;
    const per = (pick: (d: ActiveMinutesDayData) => number) => bucketize(days, d => d.date, pick, from, o.today, o.bucket, total);
    const counted = per(d => d.guideline), moderate = per(d => d.active - (d.vigorous ?? 0)), vigorous = per(d => 2 * (d.vigorous ?? 0));
    const starts = counted.map(b => b.start);

    /** An average week, over the days there are readings for. */
    const aWeek = (pick: (d: ActiveMinutesDayData) => number) => (avg(days.map(pick)) ?? 0) * 7;
    // Only weeks that are over: the running one hasn't had its chance yet, and a cut-off first one never will.
    const weeks = bucketize(days, d => d.date, d => d.guideline, from, o.today, "Week", sum)
        .filter(w => w.value != null && w.start >= from && nextBucket(w.start, "Week") <= shiftDate(o.today, 1));
    const enough = weeks.filter(w => w.value! >= WHO_MINUTES.from).length;
    const light = days.filter(d => d.light != null);
    const [training, everyday] = [sum(logged.map(d => d.training)), sum(logged.map(d => d.everyday))];

    const logs = new Map<string, { training: number; everyday: number }>();
    for (const l of logged) {
        const at = bucketStart(l.date, o.bucket), was = logs.get(at) ?? { training: 0, everyday: 0 };
        logs.set(at, { training: was.training + l.training, everyday: was.everyday + l.everyday });
    }
    const loggedText = (start: string) => {
        const l = logs.get(start);
        if (!l) return undefined;
        const parts = [l.training > 0 && t("{time} training", { time: long(l.training) }), l.everyday > 0 && t("{time} everyday", { time: long(l.everyday) })].filter(Boolean);
        return parts.length ? t("Logged: {what}", { what: parts.join(" · ") }) : undefined;
    };

    const average = days.length ? (o.bucket === "Day" ? avg(days.map(d => d.guideline))! : aWeek(d => d.guideline)) : null;
    return {
        loading: false, error: null, bucket: o.bucket,
        empty: days.length ? null : t("No active minutes in this period. They come from Google Health or your own script."),
        starts,
        points: toPoints(starts, { moderate: moderate.map(b => b.value), vigorous: vigorous.map(b => b.value) }),
        series: [
            { key: "moderate", label: split ? t("Moderate") : t("Active minutes"), kind: "bars", color: "var(--chart-1)", stack: "active" },
            ...(split ? [{ key: "vigorous", label: t("Vigorous"), kind: "bars" as const, color: "var(--chart-1-soft)", stack: "active" }] : []),
        ],
        refBand: o.bucket === "Day" ? null : { ...WHO_MINUTES, label: t("WHO range") },
        fromZero: true,
        summary: { label: o.bucket === "Day" ? t("Average") : t("Average week"), value: average == null ? "–" : fmt(average), unit: "min" },
        pointHeadline: i => ({ value: counted[i].value == null ? "–" : fmt(counted[i].value!), unit: o.bucket === "Month" ? t("min a week") : "min" }),
        legend: [
            { label: split ? t("Moderate") : t("Active minutes"), color: "var(--chart-1)", kind: "bar", note: t("Movement like brisk walking or cycling, as your device measures it. Light movement isn't counted.") },
            ...(split ? [{ label: t("Vigorous, counted twice"), color: "var(--chart-1-soft)", kind: "bar" as const, note: t("Movement like running. One minute counts as two moderate ones.") }] : []),
            ...(o.bucket === "Day" ? [] : [{ label: t("WHO range: {from} to {to} min a week", WHO_MINUTES), color: "var(--chart-1-wash)", kind: "bar" as const, note: o.rangeNote }]),
        ],
        facts: [],
        factGroups: days.length ? [
            { label: t("An average week"), stats: [
                ...(split ? [
                    { label: t("Moderate"), value: minutes(aWeek(d => d.active - (d.vigorous ?? 0))) },
                    { label: t("Vigorous"), value: minutes(aWeek(d => d.vigorous ?? 0)) },
                ] : [{ label: t("Active minutes"), value: minutes(aWeek(d => d.active)) }]),
                ...(light.length ? [{ label: t("Light, not counted"), value: long((avg(light.map(d => d.light!)) ?? 0) * 7) }] : []),
                ...(weeks.length > 1 ? [{ label: t("Weeks of {min} min or more", { min: WHO_MINUTES.from }), value: `${enough}/${weeks.length}` }] : []),
            ] },
            ...(training + everyday > 0 ? [{ label: t("Logged in this period"), stats: [
                { label: t("Training"), value: long(training) }, { label: t("Everyday"), value: long(everyday) },
            ] }] : []),
        ] : [],
        rows: counted.map((b, i) => ({ b, i })).filter(x => x.b.value != null).reverse().map(({ b }) => ({
            key: b.start, label: o.bucket === "Day" ? dayLabel(b.start) : bucketLabel(b.start, o.bucket), value: minutes(b.value!), sub: loggedText(b.start),
        })),
    };
}
