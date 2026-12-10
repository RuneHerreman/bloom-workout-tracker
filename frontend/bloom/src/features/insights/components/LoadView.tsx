import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Bar, CartesianGrid, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Scatter, Tooltip, XAxis, YAxis } from "recharts";
import InfoHint from "../../../components/general/InfoHint.tsx";
import PageLoader from "../../../components/general/PageLoader.tsx";
import { usePreferences } from "../../../context/PreferencesContext.tsx";
import { isSessionRpeEnabled } from "../../logbook/sessionRpe.ts";
import type { Range } from "../analysis.ts";
import { getTrainingLoad, type TrainingLoadData, type TrainingLoadDay } from "../api.ts";
import { localTime } from "../bodySeries.ts";
import { isoDate } from "../healthSeries.ts";
import { buildingNote, coverageNote, estimateNote, explain, rampNote, signed } from "../loadText.ts";
import { formatTick, niceAxis, timeTicks } from "./chartAxis.ts";
import { AXIS_TICK, VizTooltip } from "./ChartParts.tsx";

const DAY = 86_400_000;
/** The API's limit on one request. */
const MAX_DAYS = 4000;

type Point = TrainingLoadDay & { t: number; /** On the baseline, where a day has sessions without a load. */ gap: number | null };

const whole = (v: number | null) => (v == null ? "—" : String(Math.round(v)));
const fmtDay = (t: number) => new Date(t).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" });

const sessions = (n: number) => `${n} session${n === 1 ? "" : "s"}`;

/** The time axis every chart here shares, so they line up. */
function timeAxis(points: Point[]) {
    const first = points[0].t, last = points.at(-1)!.t;
    const ticks = timeTicks(new Date(first), new Date(last));
    return {
        dataKey: "t", type: "number" as const, scale: "time" as const, domain: [first - DAY / 2, last + DAY / 2], ticks,
        tickFormatter: (t: number, i: number) => formatTick(t, ticks[i - 1], (last - first) / DAY),
        tick: AXIS_TICK, tickLine: false, axisLine: false, tickMargin: 8,
    };
}

const MARGIN = { top: 12, right: 12, bottom: 0, left: 0 };

function DayTooltip({ point: p }: { point: Point }) {
    return (
        <VizTooltip
            title={fmtDay(p.t)}
            rows={[
                ...(p.fitness == null ? [] : [{ label: "Fitness, what you're used to", value: whole(p.fitness), color: "var(--viz-1)" }]),
                ...(p.fatigue == null ? [] : [{ label: "Fatigue, what you still carry", value: whole(p.fatigue), color: "var(--viz-2)" }]),
                ...(p.form == null ? [] : [{ label: "Form, fitness − fatigue", value: signed(p.form), color: "var(--ink)" }]),
                { label: "Load that day", value: p.load == null ? "Not known" : whole(p.load), color: "var(--viz-axis)" },
                ...(p.missing > 0 ? [{ label: "Without a load", value: sessions(p.missing) }] : []),
            ]}
        />
    );
}

/** Fitness, fatigue and form as lines. */
function FormChart({ points, ariaLabel }: { points: Point[]; ariaLabel: string }) {
    const values = points.flatMap(p => [p.fitness, p.fatigue, p.form]).filter((v): v is number => v != null);
    const { domain, ticks } = niceAxis(Math.min(0, ...values), Math.max(10, ...values) * 1.03, 4, -Infinity);
    const line = { type: "monotone" as const, dot: false, connectNulls: false, isAnimationActive: false };
    return (
        <div className="viz-chart load-chart" role="img" aria-label={ariaLabel}>
            <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={points} margin={MARGIN}>
                    <CartesianGrid vertical={false} stroke="var(--viz-grid)" />
                    <XAxis {...timeAxis(points)} />
                    <YAxis domain={domain} ticks={ticks} allowDataOverflow tick={AXIS_TICK} tickLine={false} axisLine={false} width={44} />
                    <Tooltip cursor={{ stroke: "var(--viz-axis)", strokeDasharray: "3 3" }}
                        content={({ active, payload }) => (active && payload?.[0] ? <DayTooltip point={payload[0].payload as Point} /> : null)} />
                    {domain[0] < 0 && <ReferenceLine y={0} stroke="var(--viz-axis)" strokeOpacity={0.6} />}
                    <Line {...line} dataKey="fatigue" stroke="var(--viz-2)" strokeWidth={1.5} />
                    <Line {...line} dataKey="form" stroke="var(--ink)" strokeWidth={1.5} strokeDasharray="5 4" />
                    <Line {...line} dataKey="fitness" stroke="var(--viz-1)" strokeWidth={2.5} />
                </ComposedChart>
            </ResponsiveContainer>
        </div>
    );
}

/** One bar a day; a hollow dot marks a day with sessions the bar leaves out. */
function DayBars({ points, value, ariaLabel, tooltip }: { points: Point[]; value: "load" | "trimp"; ariaLabel: string; tooltip: (p: Point) => React.ReactNode }) {
    const { domain, ticks } = niceAxis(0, Math.max(10, ...points.map(p => p[value] ?? 0)) * 1.05, 2);
    return (
        <div className="viz-chart load-bars" role="img" aria-label={ariaLabel}>
            <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={points} margin={MARGIN}>
                    <CartesianGrid vertical={false} stroke="var(--viz-grid)" />
                    <XAxis {...timeAxis(points)} />
                    <YAxis domain={domain} ticks={ticks} tick={AXIS_TICK} tickLine={false} axisLine={false} width={44} />
                    <Tooltip cursor={{ fill: "var(--viz-cursor)" }}
                        content={({ active, payload }) => (active && payload?.[0] ? tooltip(payload[0].payload as Point) : null)} />
                    <Bar dataKey={value} fill="var(--viz-axis)" fillOpacity={0.55} maxBarSize={14} radius={[2, 2, 0, 0]} isAnimationActive={false} />
                    {value === "load" && (
                        <Scatter dataKey="gap" isAnimationActive={false}
                            shape={(props: { cx?: number; cy?: number; payload?: Point }) =>
                                props.cx == null || props.cy == null || props.payload?.gap == null ? <g /> : (
                                    <circle cx={props.cx} cy={props.cy - 4} r={3} fill="var(--viz-surface)" stroke="var(--viz-axis)" strokeWidth={1.5} />
                                )} />
                    )}
                </ComposedChart>
            </ResponsiveContainer>
        </div>
    );
}

function Stat({ label, hint, value, note }: { label: string; hint: string; value: string; note?: string }) {
    return (
        <div>
            <dt className="load-stat-label">{label} <InfoHint title={label} label={`What is ${label.toLowerCase()}?`}>{hint}</InfoHint></dt>
            <dd>{value}</dd>
            {note && <dd className="record-note">{note}</dd>}
        </div>
    );
}

function CardioPanel({ load, points, period }: { load: TrainingLoadData; points: Point[]; period: string }) {
    const measured = points.filter(p => p.trimp != null);
    const total = measured.reduce((n, p) => n + p.trimp!, 0);
    return (
        <section className="panel">
            <header className="panel-head">
                <h2 className="panel-title">Cardio load from heart rate</h2>
                <p className="panel-desc">
                    {load.trimpMethod === "Banister" ? "TRIMP (Banister): minutes, weighted by how much of your heart-rate reserve you used"
                        : load.trimpMethod === "Edwards" ? "TRIMP (Edwards): minutes, weighted by heart-rate zone"
                            : `${sessions(load.heartRateSessions)} with a heart rate this period`}
                </p>
            </header>
            {load.trimpMethod === null ? (
                <p className="load-note">Set your <Link to="/profile/zones">heart-rate zones</Link> to see how hard these were on your heart.</p>
            ) : measured.length === 0 ? (
                <p className="load-note">Your activities are still being processed. Check back later.</p>
            ) : (
                <>
                    <DayBars points={points} value="trimp" ariaLabel={`Cardio load (TRIMP) per day between ${period}`}
                        tooltip={p => <VizTooltip title={fmtDay(p.t)} rows={[{ label: "TRIMP", value: p.trimp == null ? "None" : whole(p.trimp), color: "var(--viz-axis)" }]} />} />
                    <p className="load-note">
                        {whole(total)} in total. A separate scale from the load above, which also counts your strength sessions.
                        {load.trimpMethod === "Edwards" && <> With your sex, maximum and resting heart rate in your <Link to="/profile/zones">profile</Link>, Bloom uses Banister's more precise formula.</>}
                    </p>
                </>
            )}
        </section>
    );
}

/** Training load (#87): fitness, fatigue and form from every rated session, over the Insights period. */
function LoadView({ range }: { range: Range }) {
    const { preferences } = usePreferences();
    const to = isoDate(range.end);
    const from = isoDate(new Date(Math.max(range.start.getTime(), range.end.getTime() - MAX_DAYS * DAY)));
    const [result, setResult] = useState<{ key: string; load: TrainingLoadData | null } | null>(null);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        let live = true;
        getTrainingLoad(from, to)
            .then(load => { if (live) { setResult({ key: `${from}|${to}`, load }); setError(null); } })
            .catch(e => { if (live) setError(e instanceof Error ? e.message : "Couldn't load your training load"); });
        return () => { live = false; };
    }, [from, to]);

    const load = result?.load ?? null;
    const points = useMemo<Point[]>(() => (load?.days ?? []).map(d => ({ ...d, t: localTime(d.date), gap: d.missing > 0 ? 0 : null })), [load]);

    if (error) return <div className="error-banner">{error}</div>;
    if (!result) return <PageLoader label="Loading your training load…" />;
    if (!load || points.length === 0) return <p className="viz-empty viz-empty-page">Training science is turned off.</p>;

    const ratingOff = !isSessionRpeEnabled(preferences.prompts.sessionRpe);
    const ratingNote = ratingOff && <>Session effort is turned off, so new sessions get no load. <Link to="/profile/feedback">Turn it on</Link></>;
    const covered = coverageNote(load.coverage);

    if (load.dataDays === 0) {
        return (
            <section className="panel health-empty">
                <h2 className="panel-title">No training load yet</h2>
                <p>
                    Rate how hard a session was in your <Link to="/logbook">logbook</Link>. Bloom turns that rating and the session's length into a load,
                    and shows how your fitness and fatigue follow from it.
                </p>
                {covered && <p>{covered}</p>}
                {ratingNote && <p>{ratingNote}</p>}
                <p><Link to="/methods">How it's worked out</Link></p>
            </section>
        );
    }

    const today = points.at(-1)!;
    const hints = explain(load);
    const period = `${fmtDay(points[0].t)} and ${fmtDay(today.t)}`;
    const notes = [covered, estimateNote(load.coverage, load.minutesPerSet)].filter(Boolean);

    return (
        <>
            <section className="panel load-panel">
                <header className="panel-head">
                    <h2 className="panel-title">Training load</h2>
                    <p className="panel-desc">From your effort ratings. <Link to="/methods" className="widget-link">How it's worked out</Link></p>
                </header>
                {load.building && <p className="load-building">{buildingNote(load.dataDays)}</p>}
                <dl className="records">
                    <Stat label="Fitness" hint={hints.fitness} value={whole(today.fitness)} />
                    <Stat label="Fatigue" hint={hints.fatigue} value={whole(today.fatigue)} />
                    {!load.building && <Stat label="Form" hint={hints.form} value={today.form == null ? "—" : signed(today.form)} />}
                    {load.ramp !== null && <Stat label="Last 7 days" hint={hints.ramp} value={signed(load.ramp)} note={`fitness ${rampNote(load.ramp)}`} />}
                </dl>
                <FormChart points={points} ariaLabel={`Fitness, fatigue and form between ${period}`} />
                <ul className="trend-legend">
                    <li><span className="trend-key trend-key-series plain" aria-hidden />Fitness</li>
                    <li><span className="trend-key load-key-fatigue" aria-hidden />Fatigue</li>
                    {!load.building && <li><span className="trend-key load-key-form" aria-hidden />Form</li>}
                </ul>
                <DayBars points={points} value="load" ariaLabel={`Load per day between ${period}`} tooltip={p => <DayTooltip point={p} />} />
                <ul className="trend-legend">
                    <li><span className="trend-key health-key-bar" aria-hidden />Daily load <InfoHint title="Daily load" label="What is daily load?">{hints.load}</InfoHint></li>
                    {points.some(p => p.gap !== null) && <li><span className="trend-key load-key-gap" aria-hidden />Session without a load</li>}
                </ul>
                {notes.map(n => <p key={n} className="load-note">{n}</p>)}
                {ratingNote && <p className="load-note">{ratingNote}</p>}
            </section>
            {load.heartRateSessions > 0 && <CardioPanel load={load} points={points} period={period} />}
        </>
    );
}

export default LoadView;
