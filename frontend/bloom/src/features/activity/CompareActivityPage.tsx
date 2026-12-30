import { useEffect, useMemo, useState } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import { MapPinOff, Route } from "../../components/icons/index.tsx";
import PageHeader from "../../components/ui/PageHeader.tsx";
import Button from "../../components/ui/Button.tsx";
import EmptyState from "../../components/ui/EmptyState.tsx";
import Legend from "../../components/ui/Legend.tsx";
import ListCard, { ListCardItem } from "../../components/ui/ListCard.tsx";
import LoadFailed from "../../components/ui/LoadFailed.tsx";
import Skeleton from "../../components/general/Skeleton.tsx";
import ModuleOffPage from "../../components/general/ModuleOffPage.tsx";
import { useFeature } from "../../context/PreferencesContext.tsx";
import { locale, t } from "../../i18n/index.ts";
import { useLoad } from "../insights/metric/useLoad.ts";
import { getLogsOfEveryKind, peekLogsOfEveryKind } from "../logbook/api.ts";
import { routeLinesLoad } from "../logbook/logLoads.ts";
import { formatKm } from "../routes/routeGeometry.ts";
import { getRouteStreams, routeError } from "./api.ts";
import {
    formatClock, formatPaceMinKm, hasGps, hasValues, isSpeedSport, paceMinKm, speedKmh, speedSeries, type Series, type Streams,
} from "./activityData.ts";
import { alignOnDistance, similarRoutes, timeGap, type RouteRef } from "./compare.ts";
import CompareMap from "./components/CompareMap.tsx";
import StackedChart, { type ChartSpec } from "./components/StackedChart.tsx";
import "./activity.css";

const day = (iso: string) => new Date(iso).toLocaleDateString(locale(), { weekday: "short", day: "numeric", month: "short", year: "numeric" });

const signed = (seconds: number) => `${Math.round(seconds) < 0 ? "−" : "+"}${formatClock(Math.abs(seconds))}`;

const KM_STEPS = [0.25, 0.5, 1, 2, 5, 10, 20, 25, 50, 100];

/** The activities on the same route, to pick the one to compare with. */
function Suggestions({ current, names, onPick }: { current: RouteRef; names: Map<string, string>; onPick: (workoutId: string, exercise: number) => void }) {
    const [attempt, setAttempt] = useState(0);
    const lines = useLoad(attempt ? `${routeLinesLoad.key}:${attempt}` : routeLinesLoad.key, routeLinesLoad.load);
    const { workoutId, exercise } = current;
    const found = useMemo(() => (lines.data ? similarRoutes(lines.data, { workoutId, exercise }) : null), [lines.data, workoutId, exercise]);

    if (lines.error) return <LoadFailed onRetry={() => setAttempt(a => a + 1)}>{t("Couldn't load your routes.")}</LoadFailed>;
    if (!found) return <div aria-busy="true"><Skeleton height="12rem" /></div>;
    if (found.length === 0) return <EmptyState variant="block" icon={<Route size={20} />}>{t("No other activity follows this route yet.")}</EmptyState>;
    return (
        <section className="activity-section" aria-labelledby="compare-pick">
            <h2 className="ui-section-title" id="compare-pick">{t("On the same route")}</h2>
            <ListCard>
                {found.map(r => (
                    <ListCardItem key={r.id} onClick={() => onPick(r.workoutId, r.exercise)} trailing={formatKm(r.distanceKm)}>
                        <span className="compare-pick-name">{names.get(r.workoutId) || r.sport.charAt(0).toUpperCase() + r.sport.slice(1)}</span>
                        <span className="compare-pick-when">{day(r.startedAt)}</span>
                    </ListCardItem>
                ))}
            </ListCard>
        </section>
    );
}

/** Pace (or speed) and heart rate of both along one distance axis, and the time between them. */
function chartSpecs(current: Streams, other: Streams): ChartSpec[] {
    const along = (values: Series | null) => (values ? alignOnDistance(other.distanceM, values, current.distanceM) : null);
    const out: ChartSpec[] = [];
    const ride = isSpeedSport(current.sport);
    const unit = (mps: Series) => mps.map(v => (v == null ? null : ride ? speedKmh(v) : paceMinKm(v)));
    const mine = speedSeries(current), theirs = speedSeries(other);
    if (hasValues(mine)) {
        const aligned = along(theirs && unit(theirs));
        out.push({
            key: "pace", title: ride ? t("Speed") : t("Pace"), unit: ride ? "km/h" : "/km", color: "var(--act-pace)",
            values: unit(mine), overlay: aligned ?? undefined,
            format: ride ? v => v.toFixed(1) : formatPaceMinKm, trim: true, invert: !ride,
        });
    }
    if (hasValues(current.hr)) {
        out.push({ key: "hr", title: t("Heart rate"), unit: "bpm", color: "var(--act-hr)", values: current.hr,
            overlay: along(other.hr) ?? undefined, format: v => String(Math.round(v)) });
    }
    const gap = timeGap(current, other);
    if (gap && hasValues(gap)) {
        const end = gap.filter((v): v is number => v != null).at(-1)!;
        out.push({ key: "gap", title: t("Time gap"), unit: "", color: "var(--act-power)", values: gap, overlay: gap.map(v => (v == null ? null : 0)),
            format: signed, summary: signed(end) });
    }
    return out;
}

function Comparison({ current, other }: { current: Streams; other: Streams }) {
    const [cursor, setCursor] = useState<number | null>(null);
    const specs = useMemo(() => chartSpecs(current, other), [current, other]);
    const xs = useMemo(() => current.distanceM.map(d => d / 1000), [current]);
    const xDomain = useMemo<[number, number]>(() => [xs[0], xs[xs.length - 1]], [xs]);
    const xTicks = useMemo(() => {
        const span = xDomain[1] - xDomain[0];
        const step = KM_STEPS.find(s => span / s <= 5) ?? 100;
        return Array.from({ length: Math.floor(xDomain[1] / step) + 1 }, (_, i) => i * step).filter(v => v >= xDomain[0]);
    }, [xDomain]);
    const legend = [
        { label: day(current.startedAt), color: "var(--act-pace)" },
        { label: day(other.startedAt), color: "var(--ink-muted)", kind: "dashed" as const },
    ];

    return (
        <>
            {hasGps(current) && hasGps(other) && <section className="activity-section" aria-labelledby="compare-map">
                <h2 className="ui-section-title" id="compare-map">{t("Route")}</h2>
                <Legend items={legend} />
                <CompareMap current={current} other={other} cursor={cursor} onCursor={setCursor} />
            </section>}
            <section className="activity-section" aria-labelledby="compare-charts">
                <h2 className="ui-section-title" id="compare-charts">{t("Analysis")}</h2>
                <div className="ui-card activity-charts">
                    {specs.map((spec, i) => (
                        <StackedChart
                            key={spec.key}
                            spec={spec}
                            xs={xs}
                            xDomain={xDomain}
                            xTicks={xTicks}
                            formatX={v => `${+v.toFixed(2)}`}
                            xLabel={t("distance")}
                            cursor={cursor}
                            at={cursor != null ? `${xs[cursor].toFixed(2)} km` : null}
                            onCursor={setCursor}
                            showXAxis={i === specs.length - 1}
                            selection={null}
                        />
                    ))}
                </div>
            </section>
        </>
    );
}

interface Loaded { key: string; streams?: [Streams, Streams]; error?: string }

function CompareContent({ current, other }: { current: RouteRef; other: RouteRef | null }) {
    const [, setParams] = useSearchParams();
    const [result, setResult] = useState<Loaded | null>(null);
    const logs = useLoad("logs-every-kind", getLogsOfEveryKind, peekLogsOfEveryKind);
    const names = useMemo(() => new Map((logs.data ?? []).map(l => [l.id, l.name?.trim() ?? ""])), [logs.data]);

    const { workoutId, exercise } = current;
    const otherId = other?.workoutId, otherExercise = other?.exercise;
    const key = `${otherId}:${otherExercise ?? ""}`;
    useEffect(() => {
        if (!otherId) return;
        let alive = true;
        Promise.all([getRouteStreams(workoutId, exercise), getRouteStreams(otherId, otherExercise)]).then(
            streams => { if (alive) setResult({ key, streams }); },
            e => { if (alive) setResult({ key, error: routeError(e) }); },
        );
        return () => { alive = false; };
    }, [key, workoutId, exercise, otherId, otherExercise]);

    const pick = (id: string | null, order?: number) => setParams(params => {
        const next = new URLSearchParams(params);
        next.delete("with");
        next.delete("withExercise");
        if (id) { next.set("with", id); next.set("withExercise", String(order)); }
        return next;
    }, { replace: true });

    const settled = other && result?.key === key ? result : null;
    const back = `/activities/${current.workoutId}${current.exercise === undefined ? "" : `?exercise=${current.exercise}`}`;

    return (
        <div className="activity-page">
            <PageHeader
                title={t("Compare")}
                subtitle={names.get(current.workoutId) || undefined}
                back={{ to: back, label: t("Activity") }}
                actions={other && <Button variant="soft" onClick={() => pick(null)}>{t("Choose another")}</Button>}
            />
            <div className="page-body sections activity-body">
                {!other && <Suggestions current={current} names={names} onPick={pick} />}
                {other && !settled && (
                    <div aria-busy="true" className="activity-loading">
                        <Skeleton height="20rem" />
                        <Skeleton height="12rem" />
                    </div>
                )}
                {settled?.error && (
                    <div className="activity-empty" role="alert">
                        <MapPinOff size={28} aria-hidden />
                        <p>{settled.error}</p>
                    </div>
                )}
                {settled?.streams && <Comparison key={key} current={settled.streams[0]} other={settled.streams[1]} />}
            </div>
        </div>
    );
}

const order = (raw: string | null) => (raw !== null && /^\d+$/.test(raw) ? Number(raw) : undefined);

function CompareActivityPage() {
    const { id } = useParams();
    const [params] = useSearchParams();
    const enabled = useFeature("cardio");
    if (!enabled) return <ModuleOffPage setting="cardio" title={t("Cardio & routes")} />;
    const withId = params.get("with");
    return (
        <CompareContent
            current={{ workoutId: id ?? "", exercise: order(params.get("exercise")) }}
            other={withId ? { workoutId: withId, exercise: order(params.get("withExercise")) } : null}
        />
    );
}

export default CompareActivityPage;
