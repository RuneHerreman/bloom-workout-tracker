import { useParams } from "react-router-dom";
import EmptyState from "../../../components/ui/EmptyState.tsx";
import Button from "../../../components/ui/Button.tsx";
import { useMemo } from "react";
import { getLogs, peekLogs } from "../../logbook/api.ts";
import { peekExercises, searchExercises } from "../../exercises/api.ts";
import { getMe, peekMe } from "../../auth/api.ts";
import { gearUsage } from "../gearAnalysis.ts";
import MetricPage from "../metric/MetricPage.tsx";
import { loadingModel, type MetricModel } from "../metric/model.ts";
import { useLoad } from "../metric/useLoad.ts";
import { bucketize, RANGES, toMs } from "../range.ts";
import { metricPath, type MetricDef } from "../metrics.ts";
import { dayLabel, fmt, per, rangeProps, toPoints, usePeriod } from "./shared.ts";
import Picker from "./Picker.tsx";
import {t} from "../../../i18n/index.ts";

const duration = (min: number) => (min >= 60 ? `${Math.floor(min / 60)}h ${String(Math.round(min % 60)).padStart(2, "0")}m` : `${Math.round(min)} min`);

/**
 * Gear: what each item did (distance for shoes and bikes, sets for a belt), per day, week or month. Gear lives on the
 * logged exercises, so this page reads the whole log (the only Insights page that does).
 */
/** Totals per item have no inside of a day. */
const GEAR_RANGES = RANGES.filter(r => r !== "1D");

export function GearMetric({ def }: { def: MetricDef }) {
    const p = usePeriod(def);
    const { id } = useParams();
    const load = () => Promise.all([getLogs(), searchExercises(), getMe()]);
    const peeked = () => { const l = peekLogs(), e = peekExercises(), m = peekMe(); return l && e && m ? [l, e, m] as Awaited<ReturnType<typeof load>> : undefined; };
    const { data, loading, error } = useLoad("gear", load, peeked);

    const gear = useMemo(() => {
        if (!data) return null;
        const [logs, exercises, me] = data;
        const first = logs.reduce<string | null>((m, l) => (!m || l.loggedAt < m ? l.loggedAt : m), null)?.slice(0, 10) ?? p.today;
        const from = p.from ?? first;
        const range = { start: new Date(toMs(from)), end: new Date(toMs(p.today) + 86_399_999), days: Math.round((toMs(p.today) - toMs(from)) / 86_400_000) + 1 };
        const items = gearUsage(logs, Object.fromEntries(exercises.map(e => [e.id, e])), range, me.gear ?? []);
        return { items, from };
    }, [data, p.from, p.today]);
    const item = gear?.items.find(g => g.name === id) ?? gear?.items.find(g => g.period.sessions > 0) ?? gear?.items[0];

    const model = useMemo((): MetricModel => {
        if (!gear) return { ...loadingModel(p.bucket), loading, error };
        if (!item) return { ...loadingModel(p.bucket), loading: false, error, empty: t("No gear yet") };
        const sessions = item.sessions.filter(s => s.date.slice(0, 10) >= gear.from && s.date.slice(0, 10) <= p.today);
        const byKm = item.total.km > 0;
        const b = bucketize(sessions, s => s.date.slice(0, 10), s => (byKm ? s.km : s.sets), gear.from, p.today, p.bucket, vs => vs.reduce((a, v) => a + v, 0));
        const unit = byKm ? "km" : t("sets");
        return {
            loading: false, error, bucket: p.bucket,
            empty: sessions.length ? null : t("{name} wasn't used in this period.", { name: item.name }),
            starts: b.map(x => x.start),
            points: toPoints(b.map(x => x.start), { v: b.map(x => x.value ?? 0) }),
            series: [{ key: "v", label: byKm ? t("Distance") : t("Working sets"), kind: "bars", color: "var(--chart-1)" }],
            fromZero: true,
            summary: {
                label: t("In this period"), value: byKm ? fmt(item.period.km, 1) : fmt(item.period.sets), unit,
                diff: { label: t("All time"), value: byKm ? `${fmt(item.total.km, 0)} km` : t("{value} sets", { value: fmt(item.total.sets) }), tone: "neutral" },
            },
            pointHeadline: i => ({ value: fmt(b[i].value ?? 0, byKm ? 1 : 0), unit }),
            legend: [{ label: byKm ? t("Distance") : t("Working sets"), color: "var(--chart-1)", kind: "bar", note: t("Summed {value}.", { value: per(p.bucket) }) }],
            facts: [
                { label: t("Workouts"), value: fmt(item.period.workouts) },
                { label: t("Time"), value: duration(item.period.minutes) },
                { label: t("First used"), value: item.firstUsed ? dayLabel(item.firstUsed.slice(0, 10)) : "–" },
                { label: t("Used for"), value: item.usedFor[0]?.name ?? "–" },
            ],
            rows: [...sessions].reverse().map(s => ({
                key: `${s.logId}-${s.exerciseId}`, date: s.date.slice(0, 10), label: dayLabel(s.date.slice(0, 10)),
                value: s.km ? `${fmt(s.km, 1)} km` : t("{sets} sets", { sets: s.sets }), sub: s.minutes ? duration(s.minutes) : undefined,
            })),
        };
    }, [gear, item, loading, error, p.bucket, p.today]);

    return (
        <MetricPage title={item?.name ?? def.title} model={model} {...rangeProps(p)} ranges={GEAR_RANGES}
            picker={gear && gear.items.length > 0 ? (
                <Picker base={metricPath("gear")} selected={item?.name ?? null} allLabel={t("All gear")}
                    items={gear.items.map(g => ({ id: g.name, name: g.name, meta: g.total.km ? t("{value} km in all", { value: fmt(g.total.km) }) : t("{sessions} sessions in all", { sessions: g.total.sessions }) }))} />
            ) : null}
            nothing={gear && !gear.items.length ? <EmptyState ghost="rows" action={<Button variant="soft" to="/profile/training">{t("Add gear")}</Button>}>{t("No gear yet")}</EmptyState> : undefined} />
    );
}

