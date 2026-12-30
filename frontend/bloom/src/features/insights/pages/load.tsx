import InfoHint from "../../../components/general/InfoHint.tsx";
import MethodHint from "../../methods/MethodHint.tsx";
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import Card from "../../../components/ui/Card.tsx";
import CardHeader from "../../../components/ui/CardHeader.tsx";
import TimeChart from "../../../components/charts/TimeChart.tsx";
import { usePreferences } from "../../../context/PreferencesContext.tsx";
import { isSessionRpeEnabled } from "../../logbook/sessionRpe.ts";
import { shiftDate } from "../../food/timeline.ts";
import { getTrainingLoad, type TrainingLoadData } from "../api.ts";
import { buildingNote, BUILDING_DAYS, coverageNote, estimateNote, everydayNote, explain, rampNote, signed } from "../loadText.ts";
import { useSickSpans } from "../../sick-days/sickSpans.ts";
import MetricPage from "../metric/MetricPage.tsx";
import InsightNotes from "../components/InsightNotes.tsx";
import { loadingModel, type MetricModel } from "../metric/model.ts";
import type { MetricDef } from "../metrics.ts";
import { dayLabel, rangeProps, toPoints, usePeriod } from "./shared.ts";
import { settingPath } from "../../settings/subjects.ts";
import {t, tn} from "../../../i18n/index.ts";

/** The API's limit on one request. */
const MAX_DAYS = 4000;
const DAY_MS = 86_400_000;

const whole = (v: number | null | undefined) => (v == null ? "–" : String(Math.round(v)));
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
            .catch(e => { if (live) setError(e instanceof Error ? e.message : t("Couldn't load your training load.")); });
        return () => { live = false; };
    }, [from, p.today, key]);

    const load = result?.key === key ? result.load : null;

    const model = useMemo((): MetricModel => {
        if (!result || result.key !== key) return { ...loadingModel("Day"), loading: !error, error };
        if (!load) return { ...loadingModel("Day"), loading: false, empty: t("Training science is turned off.") };
        const days = load.days;
        const hints = explain(load);
        const today = days[days.length - 1];
        const starts = days.map(d => d.date);
        const formOf = (v: number | null | undefined) => (load.building || v == null ? "–" : signed(v));
        const pair = (f: number | null, g: number | null) => `${whole(f)} · ${whole(g)}`;
        const rated = load.coverage.sessions - load.coverage.notRated - load.coverage.noLength;
        return {
            loading: false, error, bucket: "Day",
            empty: load.dataDays === 0 ? t("Rate how hard your sessions were in the logbook to see your training load.") : null,
            starts,
            points: toPoints(starts, {
                load: days.map(d => d.load),
                fatigue: days.map(d => d.fatigue),
                fitness: days.map(d => d.fitness),
            }),
            series: [
                { key: "load", label: t("Daily load"), kind: "bars", behind: true, color: "var(--viz-axis)" },
                { key: "fatigue", label: t("Fatigue"), kind: "line", color: "var(--chart-2)", gaps: true },
                { key: "fitness", label: t("Fitness"), kind: "line", color: "var(--chart-1)", gaps: true },
            ],
            fromZero: true,
            summary: {
                label: load.building ? tn(BUILDING_DAYS - load.dataDays, "Form in {count} day", "Form in {count} days") : t("Form"), value: formOf(today?.form),
                diff: { label: t("Fitness · Fatigue"), value: pair(today?.fitness ?? null, today?.fatigue ?? null), tone: "neutral" },
            },
            pointHeadline: i => {
                const d = days[i];
                return {
                    value: formOf(d?.form), unit: d?.form != null && !load.building ? "form" : undefined,
                    diff: { label: d?.load ? t("Fitness · Fatigue · load {value}", { value: whole(d.load) }) : t("Fitness · Fatigue"), value: pair(d?.fitness ?? null, d?.fatigue ?? null), tone: "neutral" },
                };
            },
            legend: [
                { label: t("Fitness"), color: "var(--chart-1)", kind: "line", note: hints.fitness },
                { label: t("Fatigue"), color: "var(--chart-2)", kind: "line", note: hints.fatigue },
                { label: t("Daily load"), color: "var(--viz-axis)", kind: "bar", note: hints.load },
            ],
            facts: [
                { label: t("Fitness"), value: whole(today?.fitness) },
                { label: t("Fatigue"), value: whole(today?.fatigue) },
                { label: t("Form"), value: formOf(today?.form) },
                ...(load.ramp !== null ? [{ label: t("Last 7 days"), value: `${signed(load.ramp)}, ${rampNote(load.ramp)}` }] : []),
                { label: t("Sessions with a load"), value: `${rated}/${load.coverage.sessions}` },
            ],
            rows: [...days].reverse().filter(d => (d.load ?? 0) > 0 || d.missing > 0).map(d => ({
                key: d.date, label: dayLabel(d.date), value: d.load == null ? t("No load") : whole(d.load),
                sub: [t("Fitness {value} · Fatigue {value2}", { value: whole(d.fitness), value2: whole(d.fatigue) }), d.missing > 0 ? t("{value} without a load", { value: tn(d.missing, "{count} session", "{count} sessions") }) : null].filter(Boolean).join(" · "),
            })),
        };
    }, [result, key, load, error]);

    const notes = load && load.dataDays > 0 ? [
        load.building ? buildingNote(load.dataDays) : null,
        coverageNote(load.coverage),
        estimateNote(load.coverage, load.minutesPerSet),
        everydayNote(load.coverage),
    ].filter((n): n is string => !!n) : [];
    const about = load && load.dataDays > 0
        ? <MethodHint to="load" title={t("Training load")} label={t("About these numbers")}>{notes.map(n => <p key={n}>{n}</p>)}</MethodHint> : undefined;
    const ratingOff = !isSessionRpeEnabled(preferences.prompts.sessionRpe);

    return (
        <MetricPage title={def.title} model={model} {...rangeProps(p)} buckets={["Day"]} about={about}
            insights={<InsightNotes page="load" topic={["Load", "CheckIn"]} max={2} reach />}>
            {ratingOff && load && load.dataDays > 0 && (
                <Card as="section" className="metric-panel" aria-label={t("Session effort (RPE)")}>
                    <p className="metric-note">{t("Session effort is turned off, so new sessions get no load.")}{" "}<Link to={settingPath("sessionRpe")}>{t("Turn it on")}</Link></p>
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
    const sick = useSickSpans(days[0]?.date, days.at(-1)?.date);
    const measured = days.filter(d => d.trimp != null);
    const total = measured.reduce((n, d) => n + d.trimp!, 0);
    const picked = selected != null ? days[selected] : null;
    const method = load.trimpMethod === "Banister" ? t("Minutes, weighted by how much of your heart-rate reserve you used (Banister).")
        : load.trimpMethod === "Edwards" ? t("Minutes, weighted by heart-rate zone (Edwards).") : null;
    return (
        <Card as="section" className="metric-panel" aria-label={t("Cardio load from heart rate")}>
            <CardHeader title={t("Cardio load from heart rate")} info={load.trimpMethod && (
                <InfoHint help size={14} title={t("Cardio load from heart rate")} label={t("How it's worked out")}>
                    <p>{t("{method} A separate scale from the load above, which also counts strength sessions.", { method: method ?? "" })}</p>
                    {load.trimpMethod === "Edwards" && <p>{t("With your sex, maximum and resting heart rate in your")}{" "}<Link to="/profile/body#zones">{t("profile")}</Link>{t(", Bloom uses the more precise Banister formula.")}</p>}
                </InfoHint>
            )}
                subtitle={picked ? `${dayLabel(picked.date)}: ${picked.trimp == null ? "none" : whole(picked.trimp)}` : t("{value} in this period", { value: whole(total) })} />
            {load.trimpMethod === null ? (
                <p className="metric-note">{t("Set your")}{" "}<Link to="/profile/body#zones">{t("heart-rate zones")}</Link>{" "}{t("to see how hard these were on your heart.")}</p>
            ) : measured.length === 0 ? (
                <p className="metric-note">{t("Your activities are still being processed. Check back later.")}</p>
            ) : (
                <>
                    <TimeChart points={toPoints(days.map(d => d.date), { trimp: days.map(d => d.trimp) })} span={DAY_MS} fromZero height={160}
                        series={[{ key: "trimp", label: "TRIMP", kind: "bars", color: "var(--chart-1)" }]}
                        selected={selected} onSelect={setSelected} activities={sick.spans}
                        label={[t("Cardio load (TRIMP) per day. Use the arrow keys to read each day."), sick.label].filter(Boolean).join(" ")} />
                </>
            )}
        </Card>
    );
}
