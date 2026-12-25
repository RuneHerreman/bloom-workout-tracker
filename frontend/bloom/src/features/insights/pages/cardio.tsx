import { useMemo } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import Segmented from "../../../components/general/Segmented.tsx";
import { getBestEfforts } from "../../activity/bestEffortsApi.ts";
import { effortDetail, effortValue } from "../../activity/bestEfforts.ts";
import { formatPaceMinKm } from "../../activity/activityData.ts";
import MetricPage from "../metric/MetricPage.tsx";
import { loadingModel, type MetricModel } from "../metric/model.ts";
import { useLoad } from "../metric/useLoad.ts";
import { cardioPath, getCardioSeries, peekSeries, type CardioSeries } from "../api.ts";
import { toMs } from "../range.ts";
import { metricPath, type MetricDef } from "../metrics.ts";
import { avg, dayLabel, fmt, per, perLabel, rangeProps, toPoints, usePeriod } from "./shared.ts";
import Picker from "./Picker.tsx";
import InsightNotes from "../components/InsightNotes.tsx";
import RacePredictions from "../../predictions/RacePredictions.tsx";
import CriticalSpeed from "../../predictions/CriticalSpeed.tsx";
import {t} from "../../../i18n/index.ts";

type Show = "distance" | "time" | "pace";
const SHOWS: { value: Show; label: string }[] = [{ value: "distance", label: t("Distance") }, { value: "time", label: t("Time") }, { value: "pace", label: t("Pace") }];

const pace = (sec: number | null) => (sec == null ? "–" : formatPaceMinKm(sec / 60));
const duration = (min: number) => (min >= 60 ? `${Math.floor(min / 60)}h ${String(Math.round(min % 60)).padStart(2, "0")}m` : `${Math.round(min)} min`);

export function CardioMetric({ def }: { def: MetricDef }) {
    const p = usePeriod(def);
    const { id } = useParams();
    const [params, setParams] = useSearchParams();
    const show = (SHOWS.some(s => s.value === params.get("show")) ? params.get("show") : "distance") as Show;
    const setShow = (s: Show) => setParams(prev => { const n = new URLSearchParams(prev); n.set("show", s); return n; }, { replace: true });
    const path = cardioPath(id ?? null, p.from, p.today, p.bucket);
    const { data, loading, error } = useLoad(path, () => getCardioSeries(id ?? null, p.from, p.today, p.bucket), () => peekSeries<CardioSeries>(path));

    const model = useMemo((): MetricModel => {
        if (!data) return { ...loadingModel(p.bucket), loading, error };
        const pts = data.points;
        const starts = pts.map(x => x.start);
        const values = pts.map(x => (show === "distance" ? x.distanceKm : show === "time" ? x.minutes : x.paceSecPerKm == null ? null : x.paceSecPerKm / 60));
        const f = (v: number) => (show === "distance" ? fmt(v, 1) : show === "time" ? duration(v) : formatPaceMinKm(v));
        const unit = show === "distance" ? "km" : show === "pace" ? "/km" : undefined;
        const s = data.sessions;
        const totalKm = s.reduce((a, x) => a + x.distanceKm, 0), totalMin = s.reduce((a, x) => a + x.minutes, 0);
        const paced = s.filter(x => x.paceSecPerKm != null);
        const avgPace = paced.length ? paced.reduce((a, x) => a + x.minutes, 0) * 60 / paced.reduce((a, x) => a + x.distanceKm, 0) : null;
        const mean = show === "pace" ? (avgPace == null ? null : avgPace / 60) : avg(values.map(v => v ?? 0));
        const names = new Map(data.activities.map(a => [a.exerciseId, a.name]));
        return {
            loading: false, error, bucket: p.bucket,
            empty: s.length ? (show === "pace" && !paced.length ? t("Log distance and time to see your pace.") : null) : t("No cardio in this period yet."),
            starts,
            points: toPoints(starts, { v: values }),
            series: [{ key: "v", label: SHOWS.find(x => x.value === show)!.label, kind: show === "pace" ? "line" : "bars", color: "var(--chart-1)" }],
            invert: show === "pace", fromZero: show !== "pace",
            summary: {
                label: show === "pace" ? t("Average pace") : perLabel(p.bucket), value: mean == null ? "–" : f(mean), unit,
                diff: show === "pace" ? null : { label: t("Total"), value: show === "distance" ? `${fmt(totalKm, 1)} km` : duration(totalMin), tone: "neutral" },
            },
            pointHeadline: i => ({ value: values[i] == null ? "–" : f(values[i]!), unit }),
            legend: [{
                label: SHOWS.find(x => x.value === show)!.label, color: "var(--chart-1)", kind: show === "pace" ? "line" : "bar",
                note: show === "pace" ? t("Time over distance {value}; faster is higher.", { value: per(p.bucket) }) : t("Summed {value}.", { value: per(p.bucket) }),
            }],
            facts: s.length ? [
                { label: t("Sessions"), value: fmt(s.length) },
                { label: t("Distance"), value: `${fmt(totalKm, 1)} km` },
                { label: t("Time"), value: duration(totalMin) },
                { label: t("Average pace"), value: avgPace == null ? "–" : `${pace(avgPace)} /km` },
            ] : [],
            rows: s.map(x => ({
                key: `${x.workoutId}-${x.exerciseId}`, label: dayLabel(x.date),
                value: x.distanceKm ? `${fmt(x.distanceKm, 1)} km` : duration(x.minutes),
                sub: [names.get(x.exerciseId), x.distanceKm && x.minutes ? duration(x.minutes) : null, x.paceSecPerKm ? `${pace(x.paceSecPerKm)} /km` : null].filter(Boolean).join(" · "),
            })),
        };
    }, [data, loading, error, p.bucket, show]);

    const selectedName = data?.activities.find(a => a.exerciseId === data.selected)?.name;
    return (
        <MetricPage title={selectedName ?? def.title} model={model} {...rangeProps(p)}
            controls={<Segmented label={t("Show")} options={SHOWS} value={show} onChange={setShow} />}
            picker={data && data.activities.length > 0 ? (
                <Picker base={metricPath("cardio")} selected={data.selected ?? null} allLabel={t("All activities")}
                    leading={<Link to={{ pathname: metricPath("cardio"), search: params.toString() }} replace
                        className={`metric-chip${data.selected ? "" : " active"}`} aria-current={data.selected ? undefined : "true"}><span className="ui-label">{t("All cardio")}</span></Link>}
                    items={data.activities.map(a => ({ id: a.exerciseId, name: a.name, meta: t("{sessions} sessions · {value} km", { sessions: a.sessions, value: fmt(a.distanceKm, 1) }) }))} />
            ) : null}
            insights={<InsightNotes page="cardio" outcomes={["RunningPace"]} max={2} reach />} />
    );
}

export function BestEffortsMetric({ def }: { def: MetricDef }) {
    const p = usePeriod(def);
    const { id } = useParams();
    const { data, loading, error } = useLoad("best-efforts", getBestEfforts);
    const recordId = (r: { sport: string; key: string }) => `${r.sport.toLowerCase()}-${r.key}`;
    const record = data?.find(r => recordId(r) === id) ?? data?.find(r => r.key === "5k") ?? data?.[0];

    const model = useMemo((): MetricModel => {
        if (!data) return { ...loadingModel("Day"), loading, error };
        if (!record) return { ...loadingModel("Day"), loading: false, error, empty: t("Best efforts come from activities with a GPS track (a GPX file or Strava).") };
        const lowerIsBetter = record.kind === "Distance";
        const steps = record.progression.filter(e => (p.from ? e.startedAt.slice(0, 10) >= p.from : true));
        const value = (e: typeof steps[number]) => (record.kind === "Distance" ? e.effort.durationS / 60 : record.kind === "Power" ? e.effort.avgPowerW ?? 0 : e.effort.avgSpeedMps * 3.6);
        const starts = steps.map(e => e.startedAt.slice(0, 10));
        return {
            loading: false, error, bucket: "Day",
            empty: steps.length ? null : t("No new best in this period. Try a longer range."),
            starts,
            points: steps.map(e => ({ t: toMs(e.startedAt.slice(0, 10)), values: { v: value(e) } })),
            series: [{ key: "v", label: record.label, kind: "line", color: "var(--chart-2)" }],
            invert: lowerIsBetter,
            axis: lowerIsBetter ? "clock" : undefined,
            summary: { label: t("Best {label}", { label: record.label }), value: effortValue(record.best.effort), diff: { label: record.kind === "Distance" ? t("Pace") : t("Detail"), value: effortDetail(record.best.effort), tone: "neutral" } },
            pointHeadline: i => ({ value: effortValue(steps[i].effort), label: `${dayLabel(starts[i])}` }),
            legend: [{ label: t("Your record over time"), color: "var(--chart-2)", kind: "line", note: t("Each point beat every effort before it.") }],
            facts: [
                { label: t("Activities"), value: fmt(record.activities) },
                { label: t("Improvements"), value: fmt(Math.max(0, record.progression.length - 1)) },
            ],
            rows: [...steps].reverse().map(e => ({ key: `${e.workoutId}-${e.startedAt}`, label: dayLabel(e.startedAt.slice(0, 10)), value: effortValue(e.effort), sub: `${e.sport} · ${effortDetail(e.effort)}` })),
        };
    }, [data, loading, error, record, p.from]);

    return (
        <MetricPage title={record ? `${record.label} ${record.sport.toLowerCase()}` : def.title} model={model} {...rangeProps(p)}
            picker={data && data.length > 0 ? (
                <Picker base={metricPath("best-efforts")} selected={record ? recordId(record) : null} allLabel={t("All efforts")} chips={5}
                    items={data.map(r => ({ id: recordId(r), name: `${r.label} ${r.sport === "Running" ? "run" : "ride"}`, meta: t("Best {value}", { value: effortValue(r.best.effort) }) }))} />
            ) : null}>
            {record?.sport === "Running" && <RacePredictions />}
            {record?.sport === "Running" && <CriticalSpeed />}
        </MetricPage>
    );
}
