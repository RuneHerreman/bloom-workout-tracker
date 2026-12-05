import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { getHealth, peekHealth, type HealthData } from "../../health/api.ts";
import HealthChart from "./HealthChart.tsx";
import PageLoader from "../../../components/general/PageLoader.tsx";
import {
    STEPS_GOAL, buildMetric, fetchWindow, formatHours, hasHealthData, sleepDetails, sourceLabel,
    type HealthMetric, type MetricSeries,
} from "../healthSeries.ts";
import { formatEntryDate } from "../../body/api.ts";
import type { Range } from "../analysis.ts";

const fmtRange = (start: Date, end: Date) =>
    `${start.toLocaleDateString("en-GB", { day: "numeric", month: "short" })} – ${end.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}`;

const steps = (v: number) => Math.round(v).toLocaleString("en-GB");
const stepsAxis = (v: number) => (v >= 1000 ? `${Math.round(v / 100) / 10}k` : String(v));
const bpm = (v: number) => `${Math.round(v)} bpm`;
const ms = (v: number) => `${Math.round(v)} ms`;
const hoursAxis = (v: number) => `${v} h`;
const minutes = (v: number | null) => (v == null ? "—" : formatHours(v / 60));
const wholeMinutes = (v: number | null) => (v == null ? "—" : String(Math.round(v)));

function Sources({ series }: { series: MetricSeries }) {
    if (!series.sources.length) return null;
    return <>From {series.sources.map(sourceLabel).join(", ")}</>;
}

/** A panel per metric: what it is, where it came from, two or three numbers and the chart. */
function MetricPanel({ title, series, stats, children }: { title: string; series: MetricSeries; stats: { label: string; value: string; note?: string }[]; children: ReactNode }) {
    return (
        <section className="panel health-panel">
            <header className="panel-head">
                <h2 className="panel-title">{title}</h2>
                <p className="panel-desc">
                    {series.count ? <Sources series={series} /> : "No readings this period"}
                </p>
            </header>
            {series.count > 0 && (
                <>
                    <dl className="records health-records">
                        {stats.map(s => (
                            <div key={s.label}>
                                <dt>{s.label}</dt>
                                <dd>{s.value}</dd>
                                {s.note && <dd className="record-note">{s.note}</dd>}
                            </div>
                        ))}
                    </dl>
                    {children}
                </>
            )}
        </section>
    );
}

/** Steps, sleep, resting heart rate and HRV over the Insights period, from whatever sources push data to Bloom. */
function HealthView({ range }: { range: Range }) {
    const { from, to } = fetchWindow(range);
    const [data, setData] = useState<HealthData | null>(() => peekHealth(from, to) ?? null);
    const [loading, setLoading] = useState(() => !peekHealth(from, to));
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        let live = true;
        getHealth(from, to)
            .then(d => { if (live) { setData(d); setError(null); } })
            .catch(e => { if (live) setError(e instanceof Error ? e.message : "Couldn't load health data"); })
            .finally(() => { if (live) setLoading(false); });
        return () => { live = false; };
    }, [from, to]);

    const metrics = useMemo(() => {
        if (!data) return null;
        const of = (m: HealthMetric) => buildMetric(data, m, range);
        return { steps: of("steps"), sleep: of("sleep"), restingHr: of("restingHr"), hrv: of("hrv"), stages: sleepDetails(data) };
    }, [data, range]);

    if (loading && !data) return <PageLoader label="Loading your health data…" />;
    if (error) return <div className="error-banner">{error}</div>;

    if (!hasHealthData(data) || !metrics) {
        return (
            <section className="panel health-empty">
                <h2 className="panel-title">No health data yet</h2>
                <p>
                    Steps, sleep, resting heart rate and HRV show up here once an app sends them to Bloom: a phone shortcut,
                    a Health Connect bridge or a script.
                </p>
                <ol>
                    <li>Make a token with the <code>ingest:write</code> scope under <Link to="/profile/tokens">Profile → Access tokens</Link>.</li>
                    <li>Point your app at Bloom's health API; the <Link to="/docs/import#ingest">health data API docs</Link> have the format and curl examples.</li>
                </ol>
            </section>
        );
    }

    const { stages } = metrics;
    const latest = (s: MetricSeries, f: (v: number) => string) =>
        s.latest ? { value: f(s.latest.value), note: formatEntryDate(s.latest.date) } : { value: "—" };
    const atGoal = metrics.steps.points.filter(p => p.value != null && p.value >= STEPS_GOAL).length;
    const periodStages = metrics.sleep.points.flatMap(p => (p.value == null ? [] : [stages.get(p.date)!]));
    const avgStage = (k: "deepMin" | "remMin") => {
        const vals = periodStages.flatMap(s => (s[k] == null ? [] : [s[k]!]));
        return vals.length ? vals.reduce((n, v) => n + v, 0) / vals.length : null;
    };
    const baseline = (s: MetricSeries, f: (v: number) => string) => {
        const band = s.points.at(-1)?.band;
        return band ? `${f(band[0])} – ${f(band[1])}` : "—";
    };
    const period = fmtRange(range.start, range.end);

    return (
        <div className="insights-grid health-grid">
            <MetricPanel
                title="Steps"
                series={metrics.steps}
                stats={[
                    { label: "Daily average", value: metrics.steps.average == null ? "—" : steps(metrics.steps.average) },
                    { label: "Latest", ...latest(metrics.steps, steps) },
                    { label: "Days at goal", value: `${atGoal} of ${metrics.steps.count}`, note: `${steps(STEPS_GOAL)} steps` },
                ]}
            >
                <HealthChart points={metrics.steps.points} kind="bars" format={v => `${steps(v)} steps`} formatAxis={stepsAxis}
                    valueLabel="Steps" goal={{ value: STEPS_GOAL, label: `Goal ${steps(STEPS_GOAL)}` }}
                    ariaLabel={`Daily steps between ${period}, with 7-day average and a ${steps(STEPS_GOAL)} step goal`} />
            </MetricPanel>

            <MetricPanel
                title="Sleep"
                series={metrics.sleep}
                stats={[
                    { label: "Average asleep", value: metrics.sleep.average == null ? "—" : formatHours(metrics.sleep.average) },
                    { label: "Latest", ...latest(metrics.sleep, formatHours) },
                    { label: "Deep · REM", value: `${wholeMinutes(avgStage("deepMin"))} · ${wholeMinutes(avgStage("remMin"))} min`, note: "average a night" },
                ]}
            >
                <HealthChart points={metrics.sleep.points} kind="bars" format={formatHours} formatAxis={hoursAxis} valueLabel="Asleep"
                    details={date => {
                        const s = stages.get(date);
                        if (!s) return [];
                        return [
                            ["Deep", s.deepMin], ["REM", s.remMin], ["Light", s.lightMin], ["Awake", s.awakeMin],
                        ].flatMap(([label, v]) => (v == null ? [] : [{ label: label as string, value: minutes(v as number) }]))
                            .concat(s.score == null ? [] : [{ label: "Score", value: String(s.score) }]);
                    }}
                    ariaLabel={`Hours asleep per night between ${period}, with 7-day average`} />
            </MetricPanel>

            <MetricPanel
                title="Resting heart rate"
                series={metrics.restingHr}
                stats={[
                    { label: "Average", value: metrics.restingHr.average == null ? "—" : bpm(metrics.restingHr.average) },
                    { label: "Latest", ...latest(metrics.restingHr, bpm) },
                    { label: "Your usual", value: baseline(metrics.restingHr, v => String(Math.round(v))), note: "bpm, last 60 days" },
                ]}
            >
                <HealthChart points={metrics.restingHr.points} kind="dots" format={bpm} formatAxis={v => String(v)} valueLabel="Resting HR"
                    ariaLabel={`Resting heart rate between ${period}, with 7-day average and your usual range`} />
            </MetricPanel>

            <MetricPanel
                title="HRV"
                series={metrics.hrv}
                stats={[
                    { label: "Average", value: metrics.hrv.average == null ? "—" : ms(metrics.hrv.average) },
                    { label: "Latest", ...latest(metrics.hrv, ms) },
                    { label: "Your usual", value: baseline(metrics.hrv, v => String(Math.round(v))), note: "ms RMSSD, last 60 days" },
                ]}
            >
                <HealthChart points={metrics.hrv.points} kind="dots" format={ms} formatAxis={v => String(v)} valueLabel="HRV"
                    ariaLabel={`Heart rate variability between ${period}, with 7-day average and your usual range`} />
            </MetricPanel>
        </div>
    );
}

export default HealthView;
