import { useMemo, useState } from "react";
import { usePreferences } from "../../../context/PreferencesContext.tsx";
import { getBody, getWeightNoise, peekBody, type BodyEntry } from "../../body/api.ts";
import LogWeightButton from "../../body/LogWeightButton.tsx";
import WeighInDialog from "./WeighInDialog.tsx";
import { weightTrend } from "../../../utils/bodyMath.ts";
import MetricPage from "../metric/MetricPage.tsx";
import { loadingModel, signed, type MetricModel } from "../metric/model.ts";
import { useLoad } from "../metric/useLoad.ts";
import { bucketize, toMs } from "../range.ts";
import type { MetricDef } from "../metrics.ts";
import { dayLabel, fmt, present, rangeProps, toPoints, usePeriod } from "./shared.ts";
import {t} from "../../../i18n/index.ts";

const DAY = 86_400_000;
const HIDDEN = "Hidden";

export function WeightMetric({ def }: { def: MetricDef }) {
    const p = usePeriod(def);
    const hide = usePreferences().preferences.privacy.hideSensitiveNumbers;
    // Bumped after a save or delete, so the page loads the log again.
    const [version, setVersion] = useState(0);
    const [editing, setEditing] = useState<BodyEntry | null>(null);
    const { data, loading, error } = useLoad(`body:${version}`, getBody, peekBody, true);

    const noise = useLoad(`weight-noise:${p.today}:${version}`, () => getWeightNoise(p.today));
    const threshold = noise.data?.thresholdKg ?? null;

    const model = useMemo((): MetricModel => {
        if (!data) return { ...loadingModel(p.bucket), loading, error };
        const sorted = [...data].sort((a, b) => a.date.localeCompare(b.date));
        const trend = weightTrend(sorted.map(e => ({ day: Math.round(toMs(e.date) / DAY), kg: e.weightKg })));
        const rows = sorted.map((e, i) => ({ ...e, trend: trend[i] }));
        const from = p.from ?? rows[0]?.date ?? p.today;
        const inRange = rows.filter(r => r.date >= from && r.date <= p.today);
        const scale = bucketize(inRange, r => r.date, r => r.weightKg, from, p.today, p.bucket);
        const line = bucketize(inRange, r => r.date, r => r.trend, from, p.today, p.bucket, vs => vs[vs.length - 1]);
        const starts = scale.map(b => b.start);
        const first = inRange[0], last = inRange[inRange.length - 1];
        const days = first && last ? (toMs(last.date) - toMs(first.date)) / DAY : 0;
        const kg = (v: number) => (hide ? HIDDEN : fmt(v, 1));
        const kgs = present(inRange.map(r => r.weightKg));
        return {
            loading: false, error, bucket: p.bucket, hideValues: hide, dayRows: true,
            empty: inRange.length ? null : t("No weigh-ins in this period. Log your weight from the dashboard or the + button."),
            starts,
            points: toPoints(starts, { scale: scale.map(b => b.value), trend: line.map(b => b.value) }),
            series: [
                { key: "scale", label: t("Scale weight"), kind: "dots", color: "var(--chart-1)", quiet: true },
                { key: "trend", label: t("Trend"), kind: "line", color: "var(--chart-1)" },
            ],
            summary: {
                label: t("Trend"), value: last ? kg(last.trend) : "–", unit: hide ? undefined : "kg",
                diff: first && last && first !== last ? { label: t("Difference"), value: hide ? HIDDEN : `${signed(last.trend - first.trend)} kg`, tone: "neutral" } : null,
            },
            pointHeadline: i => {
                const each = line[i].value, s = scale[i].value;
                return { value: each == null ? "–" : kg(each), unit: hide || each == null ? undefined : t("kg trend"), label: undefined, diff: s == null ? null : { label: t("Scale"), value: hide ? HIDDEN : `${fmt(s, 1)} kg`, tone: "neutral" } };
            },
            legend: [
                { label: t("Trend"), color: "var(--chart-1)", kind: "line", note: t("Your weight with the day-to-day water and food swings smoothed out.") },
                { label: t("Scale weight"), color: "var(--chart-1)", kind: "reading", note: p.bucket === "Day" ? t("What the scale said.") : t("The average scale reading per {value}.", { value: p.bucket.toLowerCase() }) },
            ],
            facts: inRange.length > 1 ? [
                { label: t("Rate"), value: hide ? HIDDEN : days >= 7 ? t("{value} kg/week", { value: signed(((last.trend - first.trend) / days) * 7, 2) }) : "–" },
                { label: t("Weigh-ins"), value: fmt(inRange.length) },
                { label: t("Lowest"), value: kg(Math.min(...kgs)) + (hide ? "" : " kg") },
                { label: t("Highest"), value: kg(Math.max(...kgs)) + (hide ? "" : " kg") },
            ] : [],
            changeClear: threshold !== null && first && last && first !== last ? Math.abs(last.trend - first.trend) > threshold : null,
            rows: [...inRange].reverse().map(r => ({ key: r.date, label: dayLabel(r.date), value: hide ? HIDDEN : `${fmt(r.weightKg, 1)} kg`, sub: hide ? undefined : t("Trend {value} kg", { value: fmt(r.trend, 1) }), onOpen: () => setEditing(r), openLabel: t("Edit weigh-in") })),
        };
    }, [data, loading, error, p.bucket, p.from, p.today, hide, threshold]);
    return (
        <>
            <MetricPage title={def.title} model={model} {...rangeProps(p)}
                controls={<LogWeightButton onLogged={() => setVersion(v => v + 1)} />} />
            {editing && <WeighInDialog entry={editing} onClose={() => setEditing(null)} onChanged={() => setVersion(v => v + 1)} />}
        </>
    );
}

export function BodyFatMetric({ def }: { def: MetricDef }) {
    const p = usePeriod(def);
    const { data, loading, error } = useLoad("body", getBody, peekBody);
    const model = useMemo((): MetricModel => {
        if (!data) return { ...loadingModel(p.bucket), loading, error };
        const readings = data.filter(e => e.bodyFatPct != null).sort((a, b) => a.date.localeCompare(b.date));
        const from = p.from ?? readings[0]?.date ?? p.today;
        const inRange = readings.filter(r => r.date >= from && r.date <= p.today);
        const b = bucketize(inRange, r => r.date, r => r.bodyFatPct, from, p.today, p.bucket);
        const first = inRange[0], last = inRange[inRange.length - 1];
        return {
            loading: false, error, bucket: p.bucket, dayRows: true,
            empty: inRange.length ? null : t("No body fat readings in this period. Add one when you log your weight."),
            starts: b.map(x => x.start),
            points: toPoints(b.map(x => x.start), { bf: b.map(x => x.value) }),
            series: [{ key: "bf", label: t("Body fat"), kind: "line", color: "var(--chart-1)" }],
            summary: {
                label: t("Latest"), value: last ? fmt(last.bodyFatPct!, 1) : "–", unit: "%",
                diff: first && last && first !== last ? { label: t("Difference"), value: t("{value} pts", { value: signed(last.bodyFatPct! - first.bodyFatPct!) }), tone: "neutral" } : null,
            },
            pointHeadline: i => ({ value: b[i].value == null ? "–" : fmt(b[i].value!, 1), unit: "%" }),
            legend: [{ label: t("Body fat"), color: "var(--chart-1)", kind: "line", note: t("Readings from a scale or another tool; compare like with like.") }],
            facts: inRange.length ? [
                { label: t("Readings"), value: fmt(inRange.length) },
                { label: t("Lowest"), value: `${fmt(Math.min(...inRange.map(r => r.bodyFatPct!)), 1)} %` },
            ] : [],
            rows: [...inRange].reverse().map(r => ({ key: r.date, label: dayLabel(r.date), value: `${fmt(r.bodyFatPct!, 1)} %` })),
        };
    }, [data, loading, error, p.bucket, p.from, p.today]);
    return <MetricPage title={def.title} model={model} {...rangeProps(p)} />;
}
