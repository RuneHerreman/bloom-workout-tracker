import type { LiftPredictionData } from "../../predictions/api.ts";
import { kgRange, liftNote, projectionPoints } from "../../predictions/predictionText.ts";
import type { LiftSeries } from "../api.ts";
import { loadingModel, signed, toneOf, type MetricModel } from "../metric/model.ts";
import { bucketize } from "../range.ts";
import { dayLabel, fmt, per, toPoints, type Period } from "./shared.ts";
import { t } from "../../../i18n/index.ts";

export type LiftShow = "e1rm" | "heaviest";

/** The PR graph (heaviest set) or the estimated 1RM with its projection. */
export function liftModel(data: LiftSeries | undefined, loading: boolean, error: string | null, prediction: LiftPredictionData | null | undefined, p: Period, show: LiftShow): MetricModel {
    if (!data) return { ...loadingModel(p.bucket), loading, error };
    const sessions = data.sessions;
    const best = bucketize(sessions, s => s.date, s => s.e1rmKg, data.from, data.to, p.bucket, vs => Math.max(...vs));
    const records = bucketize(sessions.filter(s => s.isRecord), s => s.date, s => s.e1rmKg, data.from, data.to, p.bucket, vs => Math.max(...vs));
    // Only a window ending today runs on into the future.
    const projected = prediction && p.today === p.realToday ? projectionPoints(prediction, p.today, p.bucket, p.range) : [];
    // The projection starts in the last bucket and runs on past it.
    const past = best.map(b => b.start);
    const starts = [...past, ...projected.map(x => x.start).filter(s => s > past[past.length - 1])];
    const dayAt = new Map(projected.map(x => [x.start, x.day]));
    const ahead = starts.map(s => dayAt.get(s) ?? null);
    const first = sessions[0], last = sessions[sessions.length - 1];
    const top = sessions.reduce<typeof first | null>((b, s) => (!b || s.e1rmKg > b.e1rmKg ? s : b), null);
    const heaviest = sessions.reduce<typeof first | null>((b, s) => (!b || s.heaviestKg > b.heaviestKg ? s : b), null);
    if (show === "heaviest") {
        // A new heaviest: more weight than every session before it in this period. The first one is where you start, not a PR.
        let running = sessions[0]?.heaviestKg ?? 0;
        const newHeaviest = new Set<string>();
        for (const s of sessions) if (s.heaviestKg > running) { running = s.heaviestKg; newHeaviest.add(s.workoutId); }
        const most = bucketize(sessions, s => s.date, s => s.heaviestKg, data.from, data.to, p.bucket, vs => Math.max(...vs));
        const prs = bucketize(sessions.filter(s => newHeaviest.has(s.workoutId)), s => s.date, s => s.heaviestKg, data.from, data.to, p.bucket, vs => Math.max(...vs));
        const repsAt = (i: number) => {
            const b = most[i];
            if (b?.value == null) return null;
            const end = most[i + 1]?.start;
            const s = sessions.find(x => x.heaviestKg === b.value && x.date >= b.start && (!end || x.date < end));
            return s?.repsAtHeaviest ?? null;
        };
        return {
            loading: false, error, bucket: p.bucket,
            empty: sessions.length ? null : data.lifts.length ? t("No sessions of this lift in this period.") : t("Log a weighted lift to see your heaviest sets."),
            starts: most.map(b => b.start),
            points: toPoints(most.map(b => b.start), { kg: most.map(b => b.value), pr: prs.map(b => b.value) }),
            series: [
                { key: "kg", label: t("Heaviest set"), kind: "line", color: "var(--chart-1)", plain: true },
                { key: "pr", label: t("New PR"), kind: "dots", color: "var(--chart-2)" },
            ],
            summary: {
                label: t("PR"), value: heaviest ? fmt(heaviest.heaviestKg, 1) : "–", unit: heaviest ? `kg × ${heaviest.repsAtHeaviest}` : "kg",
                diff: sessions.length > 1 ? { label: t("Difference"), value: `${signed(last.heaviestKg - first.heaviestKg)} kg`, tone: toneOf(last.heaviestKg - first.heaviestKg, true) } : null,
            },
            pointHeadline: i => {
                const v = most[i]?.value, reps = repsAt(i);
                return { value: v == null ? "–" : fmt(v, 1), unit: reps ? `kg × ${reps}` : "kg" };
            },
            legend: [
                { label: t("Heaviest set"), color: "var(--chart-1)", kind: "line" },
                { label: t("New PR"), color: "var(--chart-2)", kind: "dot" },
            ],
            facts: [
                { label: t("Heaviest set"), value: heaviest ? `${fmt(heaviest.heaviestKg, 1)} kg × ${heaviest.repsAtHeaviest}` : "–" },
                { label: t("Best est. 1RM"), value: top ? `${fmt(top.e1rmKg, 1)} kg` : "–" },
                { label: t("Sessions"), value: fmt(sessions.length) },
                { label: t("New PRs"), value: fmt(newHeaviest.size) },
            ],
            rows: [...sessions].reverse().map(s => ({
                key: s.workoutId, date: s.date, label: dayLabel(s.date), value: `${fmt(s.heaviestKg, 1)} kg × ${s.repsAtHeaviest}`,
                sub: [t("Est. 1RM {value} kg", { value: fmt(s.e1rmKg, 1) }), (s.sets === 1 ? t("{count} set", { count: s.sets }) : t("{count} sets", { count: s.sets })), newHeaviest.has(s.workoutId) ? t("New PR") : ""].filter(Boolean).join(" · "),
            })),
        };
    }
    return {
        loading: false, error, bucket: p.bucket,
        empty: sessions.length ? null : data.lifts.length ? t("No sessions of this lift in this period.") : t("Log a weighted lift to see its estimated 1RM."),
        starts,
        points: toPoints(starts, {
            e1rm: best.map(b => b.value), pr: records.map(b => b.value),
            ...(prediction ? { ahead: ahead.map(d => d?.kg ?? null), low: ahead.map(d => d?.lowKg ?? null), high: ahead.map(d => d?.highKg ?? null) } : {}),
        }),
        series: [
            ...(prediction ? [{ key: "ahead", label: t("Projection"), kind: "line" as const, color: "var(--chart-1)", dashed: true, band: ["low", "high"] as [string, string] }] : []),
            { key: "e1rm", label: t("Estimated 1RM"), kind: "line", color: "var(--chart-1)", plain: true },
            { key: "pr", label: t("Record"), kind: "dots", color: "var(--chart-2)" },
        ],
        summary: {
            label: t("Est. 1RM"), value: last ? fmt(last.e1rmKg, 1) : "–", unit: "kg",
            diff: sessions.length > 1 ? { label: t("Difference"), value: `${signed(last.e1rmKg - first.e1rmKg)} kg`, tone: toneOf(last.e1rmKg - first.e1rmKg, true) } : null,
        },
        pointHeadline: i => {
            const value = best[i]?.value, day = ahead[i];
            if (value == null && day) return { value: fmt(day.kg, 1), unit: "kg", diff: { label: t("Likely range"), value: kgRange(day), tone: "neutral" } };
            return { value: value == null ? "–" : fmt(value, 1), unit: "kg" };
        },
        legend: [
            { label: t("Estimated 1RM"), color: "var(--chart-1)", kind: "line", note: t("The best set's estimate {period}, from weight, reps and reps in reserve.", { period: p.bucket === "Day" ? t("per session") : per(p.bucket) }) },
            { label: t("Record"), color: "var(--chart-2)", kind: "dot", note: t("Higher than every session before it.") },
            ...(prediction ? [{ label: t("Projection"), color: "var(--chart-1)", kind: "target" as const, note: liftNote(prediction) }] : []),
        ],
        facts: [
            { label: t("Best est. 1RM"), value: top ? `${fmt(top.e1rmKg, 1)} kg` : "–" },
            { label: t("Heaviest set"), value: heaviest ? `${fmt(heaviest.heaviestKg, 1)} kg × ${heaviest.repsAtHeaviest}` : "–" },
            { label: t("Sessions"), value: fmt(sessions.length) },
            { label: t("Records"), value: fmt(sessions.filter(s => s.isRecord).length) },
            ...(prediction ? [{ label: t("In 12 weeks"), value: kgRange(prediction.days[prediction.days.length - 1]) }] : []),
            ...(prediction?.typicalErrorKg != null ? [{ label: t("Typical error"), value: `±${fmt(prediction.typicalErrorKg, 1)} kg` }] : []),
        ],
        rows: [...sessions].reverse().map(s => ({
            key: s.workoutId, date: s.date, label: dayLabel(s.date), value: `${fmt(s.e1rmKg, 1)} kg`,
            sub: [`${fmt(s.heaviestKg, 1)} kg × ${s.repsAtHeaviest}`, (s.sets === 1 ? t("{count} set", { count: s.sets }) : t("{count} sets", { count: s.sets })), s.isRecord ? t("Record") : ""].filter(Boolean).join(" · "),
        })),
    };
}
