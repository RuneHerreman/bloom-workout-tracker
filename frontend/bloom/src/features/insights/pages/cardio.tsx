import { useMemo } from "react";
import { useParams } from "react-router-dom";
import { getBestEfforts } from "../../activity/bestEffortsApi.ts";
import { effortDetail, effortValue } from "../../activity/bestEfforts.ts";
import MetricPage from "../metric/MetricPage.tsx";
import { loadingModel, type MetricModel } from "../metric/model.ts";
import { useLoad } from "../metric/useLoad.ts";
import { toMs } from "../range.ts";
import { metricPath, type MetricDef } from "../metrics.ts";
import { dayLabel, fmt, rangeProps, usePeriod } from "./shared.ts";
import Picker from "./Picker.tsx";
import { RunLevel } from "../../levels/Levels.tsx";
import RacePredictions from "../../predictions/RacePredictions.tsx";
import CriticalSpeed from "../../predictions/CriticalSpeed.tsx";
import {t} from "../../../i18n/index.ts";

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
            rows: [...steps].reverse().map(e => ({ key: `${e.workoutId}-${e.startedAt}`, date: e.startedAt.slice(0, 10), label: dayLabel(e.startedAt.slice(0, 10)), value: effortValue(e.effort), sub: `${e.sport} · ${effortDetail(e.effort)}` })),
        };
    }, [data, loading, error, record, p.from]);

    return (
        <MetricPage title={record ? `${record.label} ${record.sport.toLowerCase()}` : def.title} model={model} {...rangeProps(p)} level={record && <RunLevel record={record} />}
            picker={data && data.length > 0 ? (
                <Picker base={metricPath("best-efforts")} selected={record ? recordId(record) : null} allLabel={t("All efforts")} chips={5}
                    items={data.map(r => ({ id: recordId(r), name: `${r.label} ${r.sport === "Running" ? "run" : "ride"}`, meta: t("Best {value}", { value: effortValue(r.best.effort) }) }))} />
            ) : null}>
            {record?.sport === "Running" && <RacePredictions />}
            {record?.sport === "Running" && <CriticalSpeed />}
        </MetricPage>
    );
}
