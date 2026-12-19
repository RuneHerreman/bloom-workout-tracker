import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import { Sprout, Trophy } from "../../components/icons/index.tsx";
import ReviewTile, { ReviewTileSkeletons } from "./ReviewTile.tsx";
import HeaderComponent from "../../components/general/HeaderComponent.tsx";
import Skeleton from "../../components/general/Skeleton.tsx";
import Card from "../../components/ui/Card.tsx";
import CardHeader from "../../components/ui/CardHeader.tsx";
import StatGrid from "../../components/ui/StatGrid.tsx";
import PeriodSwitcher from "../../components/ui/PeriodSwitcher.tsx";
import LoadFailed from "../../components/ui/LoadFailed.tsx";
import InsightNotes from "../insights/components/InsightNotes.tsx";
import { usePreferences } from "../../context/PreferencesContext.tsx";
import { getPeriodSummary, type PeriodSummary } from "./api.ts";
import { against, formatKg, formatMinutes, formatNumber, percentChange, signed } from "./format.ts";
import { addDays, formatWeekRange, isoWeekId, startOfWeek, toIsoDate, weekFromParam, weekName } from "./weeks.ts";
import "../../assets/css/review-shared.css";
import ChangeNoiseTag from "../insights/ChangeNoiseTag.tsx";
import "./review.css";
import { locale } from "../../i18n/index.ts";
import {t} from "../../i18n/index.ts";

type Groups = PeriodSummary["current"]["setsByMuscleGroup"];

function ReviewSkeleton() {
    return (
        <div className="review-body" role="status" aria-label={t("Loading review")}>
            <ReviewTileSkeletons />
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
        <Card as="section" aria-label={t("Sets per muscle group")}>
            <CardHeader title={t("Sets per muscle group")} subtitle={t("Working sets vs last week")} />
            {rows.length === 0
                ? <p className="review-empty">{t("No strength sets this week.")}</p>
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
        </Card>
    );
}

function Records({ prs }: { prs: PeriodSummary["prs"] }) {
    return (
        <Card as="section" aria-label={t("Personal records")}>
            <CardHeader title={t("Personal records")} />
            {prs.length === 0
                ? <p className="review-empty"><Trophy size={16} aria-hidden />{" "}{t("No new records this week.")}</p>
                : (
                    <ul className="review-prs">
                        {prs.map(p => (
                            <li key={p.exerciseId} className="review-pr">
                                <span className="review-pr-name">{p.exerciseName}</span>
                                <span className="review-pr-weight">{formatNumber(p.weightKg)} kg</span>
                                <span className="review-pr-meta">
                                    {t("{value} kg on {value2} kg · {value3}", { value: signed(p.weightKg - p.previousBestKg), value2: formatNumber(p.previousBestKg), value3: new Date(`${p.date}T00:00:00`).toLocaleDateString(locale(), { weekday: "short" }) })}
                                </span>
                                <ChangeNoiseTag clear={p.clearChange} />
                            </li>
                        ))}
                    </ul>
                )}
        </Card>
    );
}

interface Fact { label: string; value: string; caption?: string; tag?: boolean | null }

function Facts({ title, subtitle, facts, empty }: { title: string; subtitle?: string; facts: Fact[]; empty?: ReactNode }) {
    return (
        <Card as="section" aria-label={title}>
            <CardHeader title={title} subtitle={subtitle} />
            {facts.length > 0 && (
                <StatGrid stats={facts.map(f => ({ label: f.label, value: f.value, note: f.tag == null ? f.caption : <>{f.caption} <ChangeNoiseTag clear={f.tag} /></> }))} />
            )}
            {empty}
        </Card>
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
        against(previous === null ? t("no data") : fmt(previous), hasAverage && average !== null ? fmt(average) : null);

    const health: Fact[] = [];
    if (showHealth) {
        const h = cur.health, p = prev.health, a = avg.health;
        if (h.avgSleepMinutes !== null) health.push({ label: t("Sleep per night"), value: formatMinutes(h.avgSleepMinutes), caption: compareOptional(p.avgSleepMinutes, a.avgSleepMinutes, formatMinutes) });
        if (h.avgRestingHr !== null) health.push({ label: t("Resting heart rate"), value: `${formatNumber(h.avgRestingHr, 0)} bpm`, caption: compareOptional(p.avgRestingHr, a.avgRestingHr, n => formatNumber(n, 0)) });
        if (h.avgSteps !== null) health.push({ label: t("Steps per day"), value: formatNumber(h.avgSteps, 0), caption: compareOptional(p.avgSteps, a.avgSteps, n => formatNumber(n, 0)) });
    }
    const healthMissing = showHealth && health.length === 0;
    if (showWeight && cur.health.weightKg !== null) {
        const change = cur.health.weightChangeKg;
        health.push({
            label: t("Weight"),
            value: `${formatNumber(cur.health.weightKg)} kg`,
            caption: change === null ? t("first weigh-in in a while") : t("{value} kg since the weigh-in before", { value: signed(change, 1) }),
            tag: change === null ? undefined : cur.health.weightChangeClear,
        });
    }

    const remaining = goal ? goal.periodTarget - goal.activeDays : 0;
    const cardioIdle = cur.cardio.sessions === 0;

    return (
        <div className="review-body">
            <div className="review-tiles">
                <ReviewTile
                    label={t("Sessions")}
                    value={formatNumber(cur.sessions)}
                    unit={cur.sessions === 1 ? t("workout") : t("workouts")}
                    change={percentChange(cur.sessions, prev.sessions)}
                    caption={cmp(prev.sessions, avg.sessions)}
                />
                <ReviewTile
                    label={t("Volume")}
                    value={formatKg(cur.volumeKg)}
                    change={percentChange(cur.volumeKg, prev.volumeKg)}
                    caption={cmp(prev.volumeKg, avg.volumeKg, formatKg)}
                />
                <ReviewTile
                    label={t("Working sets")}
                    value={formatNumber(cur.sets)}
                    change={percentChange(cur.sets, prev.sets)}
                    caption={cmp(prev.sets, avg.sets)}
                />
                {goal ? (
                    <ReviewTile
                        label={t("Weekly goal")}
                        value={`${goal.activeDays} / ${goal.periodTarget}`}
                        unit={t("days")}
                        caption={goal.reached ? t("Goal reached") : isCurrentWeek ? t("{remaining} more to reach your goal", { remaining }) : t("{remaining} short of the goal", { remaining })}
                    >
                        <span className="review-goal" aria-hidden>
                            <span style={{ width: `${Math.min(100, (goal.activeDays / goal.periodTarget) * 100)}%` }} />
                        </span>
                    </ReviewTile>
                ) : (
                    <ReviewTile
                        label={t("Active days")}
                        value={formatNumber(cur.activeDays)}
                        unit={cur.activeDays === 1 ? t("day") : t("days")}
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
                            title={t("Cardio")}
                            facts={cardioIdle ? [] : [
                                { label: t("Distance"), value: `${formatNumber(cur.cardio.distanceKm)} km`, caption: cmp(prev.cardio.distanceKm, avg.cardio.distanceKm, n => `${formatNumber(n)} km`) },
                                { label: t("Time"), value: formatMinutes(cur.cardio.durationMinutes), caption: cmp(prev.cardio.durationMinutes, avg.cardio.durationMinutes, formatMinutes) },
                                { label: t("Sessions"), value: formatNumber(cur.cardio.sessions), caption: cmp(prev.cardio.sessions, avg.cardio.sessions) },
                            ]}
                            empty={cardioIdle && <p className="review-empty">{t("No cardio this week.")}</p>}
                        />
                    )}
                    {(health.length > 0 || healthMissing) && (
                        <Facts
                            title={t("Health")}
                            facts={health}
                            empty={healthMissing && (
                                <p className="review-empty">
                                    <Sprout size={16} aria-hidden />{" "}{t("No health data this week.")}{" "}
                                    <Link to="/profile/connections" className="review-link">{t("Connect a source")}</Link>
                                </p>
                            )}
                        />
                    )}
                </div>
            </div>
            {recent && <InsightNotes page="review" max={2} />}
            <p className="review-foot">
                {t("Weeks run Monday to Sunday (UTC), compared with the week before and the four before that.")}{" "}
                <Link to={`/year/${monday.getFullYear()}`} className="review-link">{t("See your {value} in review", { value: monday.getFullYear() })}</Link>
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
    const [attempt, setAttempt] = useState(0);
    useEffect(() => {
        let cancelled = false;
        getPeriodSummary(from, to)
            .then(data => { if (!cancelled) setResult({ key: from, data }); })
            .catch(() => { if (!cancelled) setResult({ key: from, error: t("Couldn't load this review.") }); });
        return () => { cancelled = true; };
    }, [from, to, attempt]);
    const settled = result?.key === from ? result : null;

    // A future week or a made-up one in the address bar lands on the week it stands for.
    if (week && week !== id && !/^\d{4}-\d{2}-\d{2}$/.test(week)) return <Navigate to={`/review/week/${id}`} replace />;

    // Stepping through weeks replaces the entry: Back leaves the review instead of walking back week by week.
    const go = (delta: number) => navigate(`/review/week/${isoWeekId(addDays(monday, delta * 7))}`, { replace: true });

    return (
        <div className="review-page">
            <HeaderComponent
                title={t("Weekly review")}
                subtitle={`${weekName(monday, now)} · ${formatWeekRange(monday)}`}
                action={
                    <PeriodSwitcher unit="week" value={id.replace("-", " ")} onPrevious={() => go(-1)} onNext={() => go(1)} nextDisabled={isCurrentWeek}
                        jump={{ date: from, max: toIsoDate(addDays(startOfWeek(now), 6)), onPick: d => navigate(`/review/week/${isoWeekId(weekFromParam(d, now))}`, { replace: true }) }} />
                }
            />
            {settled?.error && <LoadFailed onRetry={() => { setResult(null); setAttempt(a => a + 1); }}>{settled.error}</LoadFailed>}
            {settled?.data && loaded ? <ReviewContent data={settled.data} monday={monday} /> : !settled?.error && <ReviewSkeleton />}
        </div>
    );
}

export default ReviewPage;
