import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import Card from "../../../components/ui/Card.tsx";
import CardHeader from "../../../components/ui/CardHeader.tsx";
import TimeChart from "../../../components/charts/TimeChart.tsx";
import { usePreferences } from "../../../context/PreferencesContext.tsx";
import { isSessionRpeEnabled } from "../../logbook/sessionRpe.ts";
import { shiftDate } from "../../food/timeline.ts";
import { getTrainingLoad, type TrainingLoadData } from "../api.ts";
import { buildingNote, coverageNote, estimateNote, explain, rampNote, signed } from "../loadText.ts";
import MetricPage from "../metric/MetricPage.tsx";
import { loadingModel, type MetricModel } from "../metric/model.ts";
import type { MetricDef } from "../metrics.ts";
import { dayLabel, rangeProps, toPoints, usePeriod } from "./shared.ts";

/** The API's limit on one request. */
const MAX_DAYS = 4000;
const DAY_MS = 86_400_000;

const whole = (v: number | null | undefined) => (v == null ? "–" : String(Math.round(v)));
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

/**
 * Training load on the metric frame: Form on top (Fitness and Fatigue beside it), one chart with fitness and fatigue
 * as lines and each day's load as quiet bars behind them (Intervals.icu, TrainingPeaks), then the notes and the days.
 */
export function LoadMetric({ def }: { def: MetricDef }) {
    const p = usePeriod(def);
    const { preferences } = usePreferences();
    const from = p.from ?? shiftDate(p.today, 1 - MAX_DAYS);
    const [result, setResult] = useState<{ key: string; load: TrainingLoadData | null } | null>(null);
    const [error, setError] = useState<string | null>(null);
    const key = `${from}|${p.today}`;

    useEffect(() => {
        let live = true;
        getTrainingLoad(from, p.today)
            .then(load => { if (live) { setResult({ key, load }); setError(null); } })
            .catch(e => { if (live) setError(e instanceof Error ? e.message : "Couldn't load your training load."); });
        return () => { live = false; };
    }, [from, p.today, key]);

    const load = result?.key === key ? result.load : null;

    const model = useMemo((): MetricModel => {
        if (!result || result.key !== key) return { ...loadingModel("Day"), loading: !error, error };
        if (!load) return { ...loadingModel("Day"), loading: false, empty: "Training science is turned off." };
        const days = load.days;
        const hints = explain(load);
        const today = days[days.length - 1];
        const starts = days.map(d => d.date);
        const formOf = (v: number | null | undefined) => (load.building || v == null ? "–" : signed(v));
        const pair = (f: number | null, g: number | null) => `${whole(f)} · ${whole(g)}`;
        const rated = load.coverage.sessions - load.coverage.notRated - load.coverage.noLength;
        return {
            loading: false, error, bucket: "Day",
            empty: load.dataDays === 0 ? "Rate how hard your sessions were in the logbook to see your training load." : null,
            starts,
            points: toPoints(starts, {
                load: days.map(d => d.load),
                fatigue: days.map(d => d.fatigue),
                fitness: days.map(d => d.fitness),
            }),
            series: [
                { key: "load", label: "Daily load", kind: "bars", behind: true, color: "var(--viz-axis)" },
                { key: "fatigue", label: "Fatigue", kind: "line", color: "var(--chart-2)", gaps: true },
                { key: "fitness", label: "Fitness", kind: "line", color: "var(--chart-1)", gaps: true },
            ],
            fromZero: true,
            summary: {
                label: "Form", value: formOf(today?.form),
                diff: { label: "Fitness · Fatigue", value: pair(today?.fitness ?? null, today?.fatigue ?? null), tone: "neutral" },
            },
            pointHeadline: i => {
                const d = days[i];
                return {
                    value: formOf(d?.form), unit: d?.form != null && !load.building ? "form" : undefined,
                    diff: { label: d?.load ? `Fitness · Fatigue · load ${whole(d.load)}` : "Fitness · Fatigue", value: pair(d?.fitness ?? null, d?.fatigue ?? null), tone: "neutral" },
                };
            },
            legend: [
                { label: "Fitness", color: "var(--chart-1)", kind: "line", note: hints.fitness },
                { label: "Fatigue", color: "var(--chart-2)", kind: "line", note: hints.fatigue },
                { label: "Daily load", color: "var(--viz-axis)", kind: "bar", note: hints.load },
            ],
            facts: [
                { label: "Fitness", value: whole(today?.fitness) },
                { label: "Fatigue", value: whole(today?.fatigue) },
                { label: "Form", value: formOf(today?.form) },
                ...(load.ramp !== null ? [{ label: "Last 7 days", value: `${signed(load.ramp)}, ${rampNote(load.ramp)}` }] : []),
                { label: "Sessions with a load", value: `${rated} of ${load.coverage.sessions}` },
            ],
            rows: [...days].reverse().filter(d => (d.load ?? 0) > 0 || d.missing > 0).map(d => ({
                key: d.date, label: dayLabel(d.date), value: d.load == null ? "No load" : whole(d.load),
                sub: [`Fitness ${whole(d.fitness)} · Fatigue ${whole(d.fatigue)}`, d.missing > 0 ? `${plural(d.missing, "session")} without a load` : null].filter(Boolean).join(" · "),
            })),
        };
    }, [result, key, load, error]);

    const notes = load && load.dataDays > 0 ? [
        load.building ? buildingNote(load.dataDays) : null,
        coverageNote(load.coverage),
        estimateNote(load.coverage, load.minutesPerSet),
    ].filter((n): n is string => !!n) : [];
    const ratingOff = !isSessionRpeEnabled(preferences.prompts.sessionRpe);

    return (
        <MetricPage title={def.title} model={model} {...rangeProps(p)} buckets={["Day"]}>
            {(notes.length > 0 || ratingOff) && (
                <Card as="section" className="metric-panel" aria-label="About these numbers">
                    {notes.map(n => <p key={n} className="metric-note">{n}</p>)}
                    {ratingOff && <p className="metric-note">Session effort is turned off, so new sessions get no load. <Link to="/profile/preferences#feedback">Turn it on</Link></p>}
                    <p className="metric-note"><Link to="/methods" className="widget-link">How it's worked out</Link></p>
                </Card>
            )}
            {load && load.heartRateSessions > 0 && <CardioLoad load={load} />}
        </MetricPage>
    );
}

/** TRIMP per day from heart rate: its own scale, so its own card. */
function CardioLoad({ load }: { load: TrainingLoadData }) {
    const [selected, setSelected] = useState<number | null>(null);
    const days = load.days;
    const measured = days.filter(d => d.trimp != null);
    const total = measured.reduce((n, d) => n + d.trimp!, 0);
    const picked = selected != null ? days[selected] : null;
    const method = load.trimpMethod === "Banister" ? "Minutes, weighted by how much of your heart-rate reserve you used (Banister)."
        : load.trimpMethod === "Edwards" ? "Minutes, weighted by heart-rate zone (Edwards)." : null;
    return (
        <Card as="section" className="metric-panel" aria-label="Cardio load from heart rate">
            <CardHeader title="Cardio load from heart rate" subtitle={picked ? `${dayLabel(picked.date)}: ${picked.trimp == null ? "none" : whole(picked.trimp)}` : `${whole(total)} in this period`} />
            {load.trimpMethod === null ? (
                <p className="metric-note">Set your <Link to="/profile/body#zones">heart-rate zones</Link> to see how hard these were on your heart.</p>
            ) : measured.length === 0 ? (
                <p className="metric-note">Your activities are still being processed. Check back later.</p>
            ) : (
                <>
                    <TimeChart points={toPoints(days.map(d => d.date), { trimp: days.map(d => d.trimp) })} span={DAY_MS} fromZero height={160}
                        series={[{ key: "trimp", label: "TRIMP", kind: "bars", color: "var(--chart-1)" }]}
                        selected={selected} onSelect={setSelected} label="Cardio load (TRIMP) per day. Use the arrow keys to read each day." />
                    <p className="metric-note">
                        {method} A separate scale from the load above, which also counts strength sessions.
                        {load.trimpMethod === "Edwards" && <> With your sex, maximum and resting heart rate in your <Link to="/profile/body#zones">profile</Link>, Bloom uses the more precise Banister formula.</>}
                    </p>
                </>
            )}
        </Card>
    );
}
