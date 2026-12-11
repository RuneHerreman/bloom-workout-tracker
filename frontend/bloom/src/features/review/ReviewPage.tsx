import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import { ChevronLeft, ChevronRight, Sprout, Trophy } from "lucide-react";
import ChangeArrow from "../../components/ui/ChangeArrow.tsx";
import HeaderComponent from "../../components/general/HeaderComponent.tsx";
import Skeleton from "../../components/general/Skeleton.tsx";
import GeneralWidget from "../dashboard/components/GeneralWidget.tsx";
import WidgetHeader from "../dashboard/components/WidgetHeader.tsx";
import InsightNotes from "../insights/components/InsightNotes.tsx";
import { usePreferences } from "../../context/PreferencesContext.tsx";
import { getPeriodSummary, type PeriodSummary } from "./api.ts";
import { against, formatKg, formatMinutes, formatNumber, percentChange, signed } from "./format.ts";
import { addDays, formatWeekRange, isoWeekId, startOfWeek, toIsoDate, weekFromParam, weekName } from "./weeks.ts";
import "../../assets/css/review-shared.css";
import "./review.css";

type Groups = PeriodSummary["current"]["setsByMuscleGroup"];

interface TileProps {
    label: string;
    value: string;
    unit?: string;
    change?: number;
    caption: ReactNode;
    children?: ReactNode;
}

/** One headline number with how it moved against last week. */
function Tile({ label, value, unit, change, caption, children }: TileProps) {
    return (
        <div className="review-tile">
            <span className="review-tile-label">{label}</span>
            <div className="review-tile-value">{value}{unit && <span className="review-tile-unit">{unit}</span>}</div>
            {children}
            <p className="review-tile-caption">
                {change !== undefined && <span className="review-change"><ChangeArrow change={change} />{Math.abs(change)}%</span>}
                {caption}
            </p>
        </div>
    );
}

function ReviewSkeleton() {
    return (
        <div className="review-body" role="status" aria-label="Loading review">
            <div className="review-tiles">
                {[0, 1, 2, 3].map(i => (
                    <div key={i} className="review-tile">
                        <Skeleton width="6rem" height="0.6rem" />
                        <Skeleton width="4rem" height="1.6rem" />
                        <Skeleton width="8rem" height="0.6rem" />
                    </div>
                ))}
            </div>
            <div className="review-grid">
                <Skeleton height="16rem" radius="var(--widget-border-radius)" />
                <Skeleton height="16rem" radius="var(--widget-border-radius)" />
            </div>
        </div>
    );
}

/** Sets per muscle group: this week as the bar, last week as a tick, the numbers spelled out underneath. */
function MuscleSets({ current, previous, average, hasAverage }: { current: Groups; previous: Groups; average: Groups; hasAverage: boolean }) {
    const rows = useMemo(() => {
        const names = new Set([...current, ...previous, ...average].map(g => g.muscleGroup));
        const sets = (list: Groups, name: string) => list.find(g => g.muscleGroup === name)?.sets ?? 0;
        return [...names]
            .map(name => ({ name, now: sets(current, name), before: sets(previous, name), avg: sets(average, name) }))
            .sort((a, b) => b.now - a.now || b.before - a.before || a.name.localeCompare(b.name));
    }, [current, previous, average]);
    const max = Math.max(1, ...rows.flatMap(r => [r.now, r.before]));
    const pct = (v: number) => `${(v / max) * 100}%`;

    return (
        <GeneralWidget
            header={<WidgetHeader title="Sets per muscle group" subtitle="Working sets, against last week" />}
            content={rows.length === 0
                ? <p className="review-empty">No strength sets this week.</p>
                : (
                    <ul className="review-muscles">
                        {rows.map(r => (
                            <li key={r.name} className="review-muscle">
                                <span className="review-muscle-name">{r.name}</span>
                                <span className="review-track" aria-hidden>
                                    <span className="review-fill" style={{ width: pct(r.now) }} />
                                    {r.before > 0 && <span className="review-tick" style={{ left: pct(r.before) }} />}
                                </span>
                                <span className="review-muscle-value">{formatNumber(r.now)}</span>
                                <span className="review-muscle-compare">
                                    {signed(r.now - r.before)} · {against(formatNumber(r.before), hasAverage ? formatNumber(r.avg) : null)}
                                </span>
                            </li>
                        ))}
                    </ul>
                )}
        />
    );
}

function Records({ prs }: { prs: PeriodSummary["prs"] }) {
    return (
        <GeneralWidget
            header={<WidgetHeader title="Personal records" subtitle="Heaviest working set, beating everything before" />}
            content={prs.length === 0
                ? <p className="review-empty"><Trophy size={16} aria-hidden /> No new records this week.</p>
                : (
                    <ul className="review-prs">
                        {prs.map(p => (
                            <li key={p.exerciseId} className="review-pr">
                                <span className="review-pr-name">{p.exerciseName}</span>
                                <span className="review-pr-weight">{formatNumber(p.weightKg)} kg</span>
                                <span className="review-pr-meta">
                                    {signed(p.weightKg - p.previousBestKg)} kg on {formatNumber(p.previousBestKg)} kg ·{" "}
                                    {new Date(`${p.date}T00:00:00`).toLocaleDateString("en-GB", { weekday: "short" })}
                                </span>
                            </li>
                        ))}
                    </ul>
                )}
        />
    );
}

interface Fact { label: string; value: string; caption?: string }

function Facts({ title, subtitle, facts, empty }: { title: string; subtitle?: string; facts: Fact[]; empty?: ReactNode }) {
    return (
        <GeneralWidget
            header={<WidgetHeader title={title} subtitle={subtitle} />}
            content={
                <>
                    {facts.length > 0 && (
                        <dl className="review-facts">
                            {facts.map(f => (
                                <div key={f.label} className="review-fact">
                                    <dt>{f.label}</dt>
                                    <dd>
                                        <span className="review-fact-value">{f.value}</span>
                                        {f.caption && <span className="review-fact-caption">{f.caption}</span>}
                                    </dd>
                                </div>
                            ))}
                        </dl>
                    )}
                    {empty}
                </>
            }
        />
    );
}

function ReviewContent({ data, monday }: { data: PeriodSummary; monday: Date }) {
    const { preferences } = usePreferences();
    const showCardio = preferences.modules.cardio;
    const showHealth = preferences.modules.healthData;
    const showWeight = !preferences.privacy.hideSensitiveNumbers;

    const { current: cur, previous: prev, average: avg, goal } = data;
    const hasAverage = data.averagePeriods > 0;
    const isCurrentWeek = toIsoDate(startOfWeek(new Date())) === data.from;
    // Insights are about the year up to now, so they'd be out of place in an old review.
    const recent = monday >= addDays(startOfWeek(new Date()), -7);
    const cmp = (previous: number, average: number, fmt: (n: number) => string = formatNumber) =>
        against(fmt(previous), hasAverage ? fmt(average) : null);

    const compareOptional = (previous: number | null, average: number | null, fmt: (n: number) => string) =>
        against(previous === null ? "no data" : fmt(previous), hasAverage && average !== null ? fmt(average) : null);

    const health: Fact[] = [];
    if (showHealth) {
        const h = cur.health, p = prev.health, a = avg.health;
        if (h.avgSleepMinutes !== null) health.push({ label: "Sleep per night", value: formatMinutes(h.avgSleepMinutes), caption: compareOptional(p.avgSleepMinutes, a.avgSleepMinutes, formatMinutes) });
        if (h.avgRestingHr !== null) health.push({ label: "Resting heart rate", value: `${formatNumber(h.avgRestingHr, 0)} bpm`, caption: compareOptional(p.avgRestingHr, a.avgRestingHr, n => formatNumber(n, 0)) });
        if (h.avgSteps !== null) health.push({ label: "Steps per day", value: formatNumber(h.avgSteps, 0), caption: compareOptional(p.avgSteps, a.avgSteps, n => formatNumber(n, 0)) });
    }
    const healthMissing = showHealth && health.length === 0;
    if (showWeight && cur.health.weightKg !== null) {
        const change = cur.health.weightChangeKg;
        health.push({
            label: "Weight",
            value: `${formatNumber(cur.health.weightKg)} kg`,
            caption: change === null ? "first weigh-in in a while" : `${signed(change, 1)} kg since the weigh-in before`,
        });
    }

    const remaining = goal ? goal.periodTarget - goal.activeDays : 0;
    const cardioIdle = cur.cardio.sessions === 0;

    return (
        <div className="review-body">
            <div className="review-tiles">
                <Tile
                    label="Sessions"
                    value={formatNumber(cur.sessions)}
                    unit={cur.sessions === 1 ? "workout" : "workouts"}
                    change={percentChange(cur.sessions, prev.sessions)}
                    caption={cmp(prev.sessions, avg.sessions)}
                />
                <Tile
                    label="Volume"
                    value={formatKg(cur.volumeKg)}
                    change={percentChange(cur.volumeKg, prev.volumeKg)}
                    caption={cmp(prev.volumeKg, avg.volumeKg, formatKg)}
                />
                <Tile
                    label="Working sets"
                    value={formatNumber(cur.sets)}
                    change={percentChange(cur.sets, prev.sets)}
                    caption={cmp(prev.sets, avg.sets)}
                />
                {goal ? (
                    <Tile
                        label="Weekly goal"
                        value={`${goal.activeDays} / ${goal.periodTarget}`}
                        unit="days"
                        caption={goal.reached ? "Goal reached" : isCurrentWeek ? `${remaining} more to reach your goal` : `${remaining} short of the goal`}
                    >
                        <span className="review-goal" aria-hidden>
                            <span style={{ width: `${Math.min(100, (goal.activeDays / goal.periodTarget) * 100)}%` }} />
                        </span>
                    </Tile>
                ) : (
                    <Tile
                        label="Active days"
                        value={formatNumber(cur.activeDays)}
                        unit={cur.activeDays === 1 ? "day" : "days"}
                        change={percentChange(cur.activeDays, prev.activeDays)}
                        caption={cmp(prev.activeDays, avg.activeDays)}
                    />
                )}
            </div>

            <div className="review-grid">
                <MuscleSets current={cur.setsByMuscleGroup} previous={prev.setsByMuscleGroup} average={avg.setsByMuscleGroup} hasAverage={hasAverage} />
                <div className="review-stack">
                    <Records prs={data.prs} />
                    {showCardio && (
                        <Facts
                            title="Cardio"
                            facts={cardioIdle ? [] : [
                                { label: "Distance", value: `${formatNumber(cur.cardio.distanceKm)} km`, caption: cmp(prev.cardio.distanceKm, avg.cardio.distanceKm, n => `${formatNumber(n)} km`) },
                                { label: "Time", value: formatMinutes(cur.cardio.durationMinutes), caption: cmp(prev.cardio.durationMinutes, avg.cardio.durationMinutes, formatMinutes) },
                                { label: "Sessions", value: formatNumber(cur.cardio.sessions), caption: cmp(prev.cardio.sessions, avg.cardio.sessions) },
                            ]}
                            empty={cardioIdle && <p className="review-empty">No cardio this week.</p>}
                        />
                    )}
                    {(health.length > 0 || healthMissing) && (
                        <Facts
                            title="Health"
                            facts={health}
                            empty={healthMissing && (
                                <p className="review-empty">
                                    <Sprout size={16} aria-hidden /> No sleep, heart rate or steps this week.{" "}
                                    <Link to="/profile/apps" className="review-link">Connect a source</Link>
                                </p>
                            )}
                        />
                    )}
                </div>
            </div>
            {recent && <InsightNotes max={2} />}
            <p className="review-foot">
                Weeks run Monday to Sunday, counted in UTC. {weekName(monday)} is compared with the week before it and the average of the four before that.{" "}
                <Link to={`/year/${monday.getFullYear()}`} className="review-link">See your {monday.getFullYear()} in review</Link>
            </p>
        </div>
    );
}

function ReviewPage() {
    const { week } = useParams();
    const navigate = useNavigate();
    const { loaded } = usePreferences();
    const now = new Date();
    const monday = weekFromParam(week, now);
    const id = isoWeekId(monday);
    const from = toIsoDate(monday);
    const to = toIsoDate(addDays(monday, 6));
    const isCurrentWeek = from === toIsoDate(startOfWeek(now));

    // The result remembers which week it belongs to, so switching weeks shows the skeleton at once.
    const [result, setResult] = useState<{ key: string; data?: PeriodSummary; error?: string } | null>(null);
    useEffect(() => {
        let cancelled = false;
        getPeriodSummary(from, to)
            .then(data => { if (!cancelled) setResult({ key: from, data }); })
            .catch(() => { if (!cancelled) setResult({ key: from, error: "Couldn't load this review." }); });
        return () => { cancelled = true; };
    }, [from, to]);
    const settled = result?.key === from ? result : null;

    // A future week or a made-up one in the address bar lands on the week it stands for.
    if (week && week !== id && !/^\d{4}-\d{2}-\d{2}$/.test(week)) return <Navigate to={`/review/week/${id}`} replace />;

    const go = (delta: number) => navigate(`/review/week/${isoWeekId(addDays(monday, delta * 7))}`);

    return (
        <div className="review-page">
            <HeaderComponent
                title="Weekly review"
                subtitle={`${weekName(monday, now)} · ${formatWeekRange(monday)}`}
                action={
                    <div className="review-week-switch" role="group" aria-label="Choose week">
                        <button type="button" onClick={() => go(-1)} aria-label="Previous week"><ChevronLeft size={16} /></button>
                        <span className="review-week-label" aria-live="polite">{id.replace("-", " ")}</span>
                        <button type="button" onClick={() => go(1)} disabled={isCurrentWeek} aria-label="Next week"><ChevronRight size={16} /></button>
                    </div>
                }
            />
            {settled?.error && <div className="error-banner" style={{ margin: "0 2rem" }}>{settled.error}</div>}
            {settled?.data && loaded ? <ReviewContent data={settled.data} monday={monday} /> : !settled?.error && <ReviewSkeleton />}
        </div>
    );
}

export default ReviewPage;
