import EmptyState from "../../components/ui/EmptyState.tsx";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import { Sprout, Trophy } from "../../components/icons/index.tsx";
import ReviewTabs from "./ReviewTabs.tsx";
import ReviewTile, { ReviewTileSkeletons } from "./ReviewTile.tsx";
import HeaderComponent from "../../components/general/HeaderComponent.tsx";
import LoadingCard from "../../components/ui/LoadingCard.tsx";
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
import "./review.css";
import { locale } from "../../i18n/index.ts";
import {t} from "../../i18n/index.ts";

type Groups = PeriodSummary["current"]["setsByMuscleGroup"];

function ReviewSkeleton() {
    const { preferences: { modules } } = usePreferences();
    return (
        <div className="page-body" role="status" aria-label={t("Loading review")}>
            <ReviewTileSkeletons labels={[t("Sessions"), t("Volume"), t("Working sets"), null]} />
            <div className="review-grid even">
                <div className="review-stack">
                    <LoadingCard title={t("Sets per muscle group")} subtitle={t("vs last week")} height="8.5rem" />
                    {modules.cardio && <LoadingCard title={t("Cardio")} height="4.5rem" />}
                </div>
                <div className="review-stack">
                    <LoadingCard title={t("Personal records")} height="11rem" />
                    {modules.healthData && <LoadingCard title={t("Health")} height="8.5rem" />}
                </div>
            </div>
        </div>
    );
}

/** Sets per muscle group: this week as the bar, last week as a tick, and the difference. */
function MuscleSets({ current, previous }: { current: Groups; previous: Groups }) {
    const rows = useMemo(() => {
        const names = new Set([...current, ...previous].map(g => g.muscleGroup));
        const sets = (list: Groups, name: string) => list.find(g => g.muscleGroup === name)?.sets ?? 0;
        return [...names]
            .map(name => ({ name, now: sets(current, name), before: sets(previous, name) }))
            .sort((a, b) => b.now - a.now || b.before - a.before || a.name.localeCompare(b.name));
    }, [current, previous]);
    const max = Math.max(1, ...rows.flatMap(r => [r.now, r.before]));
    const pct = (v: number) => `${(v / max) * 100}%`;

    return (
        <Card as="section" aria-label={t("Sets per muscle group")}>
            <CardHeader title={t("Sets per muscle group")} subtitle={t("vs last week")} />
            {rows.length === 0
                ? <EmptyState>{t("No strength sets this week.")}</EmptyState>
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
                                    {signed(r.now - r.before)}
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
                ? <EmptyState icon={<Trophy size={16} aria-hidden />}>{t("No new records this week.")}</EmptyState>
                : (
                    <ul className="review-prs">
                        {prs.map(p => (
                            <li key={p.exerciseId} className="review-pr">
                                <span className="review-pr-name">{p.exerciseName}</span>
                                <span className="review-pr-weight">{formatNumber(p.weightKg)} kg</span>
                                <span className="review-pr-meta">
                                    {t("{value} kg on {value2} kg · {value3}", { value: signed(p.weightKg - p.previousBestKg), value2: formatNumber(p.previousBestKg), value3: new Date(`${p.date}T00:00:00`).toLocaleDateString(locale(), { weekday: "short" }) })}
                                </span>
                            </li>
                        ))}
                    </ul>
                )}
        </Card>
    );
}

interface Fact { label: string; value: string; caption?: string }

function Facts({ title, subtitle, facts, empty }: { title: string; subtitle?: string; facts: Fact[]; empty?: ReactNode }) {
    return (
        <Card as="section" aria-label={title}>
            <CardHeader title={title} subtitle={subtitle} />
            {facts.length > 0 && (
                <StatGrid stats={facts.map(f => ({ label: f.label, value: f.value, note: f.caption }))} />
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

    const { current: cur, previous: prev, goal } = data;
    // Insights are about the year up to now, so they'd be out of place in an old review.
    const recent = monday >= addDays(startOfWeek(new Date()), -7);
    const cmp = (previous: number, fmt: (n: number) => string = formatNumber) => against(fmt(previous), null);
    const compareOptional = (previous: number | null, fmt: (n: number) => string) => previous === null ? undefined : cmp(previous, fmt);

    const health: Fact[] = [];
    if (showHealth) {
        const h = cur.health, p = prev.health;
        if (h.avgSleepMinutes !== null) health.push({ label: t("Sleep per night"), value: formatMinutes(h.avgSleepMinutes), caption: compareOptional(p.avgSleepMinutes, formatMinutes) });
        if (h.avgRestingHr !== null) health.push({ label: t("Resting heart rate"), value: `${formatNumber(h.avgRestingHr, 0)} bpm`, caption: compareOptional(p.avgRestingHr, n => formatNumber(n, 0)) });
        if (h.avgSteps !== null) health.push({ label: t("Steps per day"), value: formatNumber(h.avgSteps, 0), caption: compareOptional(p.avgSteps, n => formatNumber(n, 0)) });
    }
    const healthMissing = showHealth && health.length === 0;
    if (showWeight && cur.health.weightKg !== null) {
        const change = cur.health.weightChangeKg;
        health.push({
            label: t("Weight"),
            value: `${formatNumber(cur.health.weightKg)} kg`,
            caption: change === null ? undefined : `${signed(change, 1)} kg`,
        });
    }

    const cardioIdle = cur.cardio.sessions === 0;

    return (
        <div className="page-body">
            <div className="review-tiles">
                <ReviewTile
                    label={t("Sessions")}
                    value={formatNumber(cur.sessions)}
                    unit={cur.sessions === 1 ? t("workout") : t("workouts")}
                    change={percentChange(cur.sessions, prev.sessions)}
                    caption={cmp(prev.sessions)}
                />
                <ReviewTile
                    label={t("Volume")}
                    value={formatKg(cur.volumeKg)}
                    change={percentChange(cur.volumeKg, prev.volumeKg)}
                    caption={cmp(prev.volumeKg, formatKg)}
                />
                <ReviewTile
                    label={t("Working sets")}
                    value={formatNumber(cur.sets)}
                    change={percentChange(cur.sets, prev.sets)}
                    caption={cmp(prev.sets)}
                />
                {goal ? (
                    <ReviewTile
                        label={t("Weekly goal")}
                        value={`${goal.activeDays} / ${goal.periodTarget}`}
                        unit={t("days")}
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
                        caption={cmp(prev.activeDays)}
                    />
                )}
            </div>

            <div className="review-grid even">
                <div className="review-stack">
                    <MuscleSets current={cur.setsByMuscleGroup} previous={prev.setsByMuscleGroup} />
                    {showCardio && (
                        <Facts
                            title={t("Cardio")}
                            facts={cardioIdle ? [] : [
                                { label: t("Distance"), value: `${formatNumber(cur.cardio.distanceKm)} km`, caption: cmp(prev.cardio.distanceKm, n => `${formatNumber(n)} km`) },
                                { label: t("Time"), value: formatMinutes(cur.cardio.durationMinutes), caption: cmp(prev.cardio.durationMinutes, formatMinutes) },
                                { label: t("Sessions"), value: formatNumber(cur.cardio.sessions), caption: cmp(prev.cardio.sessions) },
                            ]}
                            empty={cardioIdle && <EmptyState>{t("No cardio this week.")}</EmptyState>}
                        />
                    )}
                </div>
                <div className="review-stack">
                    <Records prs={data.prs} />
                    {(health.length > 0 || healthMissing) && (
                        <Facts
                            title={t("Health")}
                            facts={health}
                            empty={healthMissing && (
                                <EmptyState>
                                    <Sprout size={16} aria-hidden />{" "}{t("No health data this week.")}{" "}
                                    <Link to="/profile/connections" className="review-link">{t("Connect a source")}</Link>
                                </EmptyState>
                            )}
                        />
                    )}
                </div>
            </div>
            {recent && <InsightNotes page="review" max={2} />}
            <p className="ui-field-hint"><Link to={`/year/${monday.getFullYear()}`} className="review-link">{t("See your {value} in review", { value: monday.getFullYear() })}</Link></p>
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
                title={t("Review")}
                subtitle={`${weekName(monday, now)} · ${formatWeekRange(monday)}`}
                action={
                    <PeriodSwitcher unit="week" value={id.replace("-", " ")} onPrevious={() => go(-1)} onNext={() => go(1)} nextDisabled={isCurrentWeek}
                        jump={{ date: from, max: toIsoDate(addDays(startOfWeek(now), 6)), onPick: d => navigate(`/review/week/${isoWeekId(weekFromParam(d, now))}`, { replace: true }) }} />
                }
            />
            <ReviewTabs value="week" />
            {settled?.error && <LoadFailed onRetry={() => { setResult(null); setAttempt(a => a + 1); }}>{settled.error}</LoadFailed>}
            {settled?.data && loaded ? <ReviewContent data={settled.data} monday={monday} /> : !settled?.error && <ReviewSkeleton />}
        </div>
    );
}

export default ReviewPage;
