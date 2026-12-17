import { useEffect, useMemo, useState } from "react";
import { Navigate, useNavigate, useParams } from "react-router-dom";
import { Download, Share2, Sprout, Trophy } from "lucide-react";
import ReviewTile, { ReviewTileSkeletons } from "../review/ReviewTile.tsx";
import HeaderComponent from "../../components/general/HeaderComponent.tsx";
import Skeleton from "../../components/general/Skeleton.tsx";
import Button from "../../components/ui/Button.tsx";
import EmptyState from "../../components/ui/EmptyState.tsx";
import ListCard, { ListCardItem } from "../../components/ui/ListCard.tsx";
import LoadFailed from "../../components/ui/LoadFailed.tsx";
import PeriodSwitcher from "../../components/ui/PeriodSwitcher.tsx";
import { metricPath } from "../insights/metrics.ts";
import Card from "../../components/ui/Card.tsx";
import CardHeader from "../../components/ui/CardHeader.tsx";
import StatGrid from "../../components/ui/StatGrid.tsx";
import { usePreferences } from "../../context/PreferencesContext.tsx";
import { against, formatKg, formatMinutes, formatNumber, percentChange, signed } from "../review/format.ts";
import { getYearInReview, type YearInReview } from "./api.ts";
import { buildHeatmap } from "./heatmap.ts";
import { biggestGains, buildShareCard, monthName, renderShareCardPng, trainedTime } from "./shareCard.ts";
import "../../assets/css/review-shared.css";
import "./year.css";
import { locale } from "../../i18n/index.ts";

const MIN_YEAR = 2000;
const WEEKDAY_LABELS = ["Mon", "", "Wed", "", "Fri", "", ""];
const shortDate = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString(locale(), { day: "numeric", month: "short" });

function YearSkeleton() {
    return (
        <div className="review-body" role="status" aria-label="Loading your year">
            <Skeleton height="11rem" radius="var(--radius-lg)" />
            <ReviewTileSkeletons />
            <Skeleton height="12rem" radius="var(--radius-lg)" />
        </div>
    );
}

/** Every day of the year as a small square, darker the more you trained. */
function Heatmap({ year, data }: { year: number; data: YearInReview }) {
    const map = useMemo(() => buildHeatmap(year, data.activeDays), [year, data.activeDays]);
    const monthAt = new Map(map.months.map(m => [m.week, m.month]));
    const days = data.current.activeDays;

    return (
        <Card as="section" aria-label="Your year, day by day">
            <CardHeader title="Your year, day by day" subtitle={`${formatNumber(days, 0)} days with a workout`} />
                <div className="year-heat-scroll" tabIndex={0} role="region" aria-label="Calendar of your workouts">
                    <div
                        className="year-heat"
                        role="img"
                        aria-label={`Calendar of ${year}: ${formatNumber(days, 0)} days with a workout, ${formatNumber(data.current.sessions, 0)} workouts in total`}
                        style={{ gridTemplateColumns: `1.75rem repeat(${map.weeks.length}, minmax(0, 1fr))` }}
                    >
                        {map.weeks.map((_, w) => (
                            <span key={`m${w}`} className="year-heat-month" aria-hidden style={{ gridColumn: w + 2, gridRow: 1 }}>
                                {monthAt.has(w) ? monthName(monthAt.get(w)!).slice(0, 3) : ""}
                            </span>
                        ))}
                        {WEEKDAY_LABELS.map((label, d) => (
                            <span key={`d${d}`} className="year-heat-weekday" aria-hidden style={{ gridColumn: 1, gridRow: d + 2 }}>{label}</span>
                        ))}
                        {map.weeks.map((column, w) => column.map((cell, d) => (
                            <span
                                key={`${w}-${d}`}
                                className="year-cell"
                                data-level={cell.level}
                                aria-hidden
                                title={cell.date ? `${shortDate(cell.date)}: ${cell.sessions === 0 ? "rest" : `${cell.sessions} ${cell.sessions === 1 ? "workout" : "workouts"}`}` : undefined}
                                style={{ gridColumn: w + 2, gridRow: d + 2 }}
                            />
                        )))}
                    </div>
                </div>
                <div className="year-heat-legend" aria-hidden>
                    <span>Rest</span>
                    {[0, 1, 2, 3].map(l => <span key={l} className="year-cell" data-level={l} />)}
                    <span>3+ workouts</span>
                </div>
        </Card>
    );
}

function TopExercises({ data }: { data: YearInReview }) {
    const max = Math.max(1, ...data.topExercises.map(e => e.sessions));
    return (
        <Card as="section" aria-label="Top exercises">
            <CardHeader title="Top exercises" subtitle="Most sessions this year" />
            {data.topExercises.length === 0
                ? <p className="review-empty">No exercises logged this year.</p>
                : (
                    <ol className="year-top">
                        {data.topExercises.map((e, i) => (
                            <li key={e.exerciseId} className="year-top-row">
                                <span className="year-top-rank" aria-hidden>{i + 1}</span>
                                <span className="year-top-name">{e.name}</span>
                                <span className="year-top-meta">{formatNumber(e.sessions, 0)} {e.sessions === 1 ? "session" : "sessions"} · {formatNumber(e.sets, 0)} sets</span>
                                <span className="review-track year-top-bar" aria-hidden>
                                    <span className="review-fill" style={{ width: `${(e.sessions / max) * 100}%` }} />
                                </span>
                            </li>
                        ))}
                    </ol>
                )}
        </Card>
    );
}

/** Sessions per month, the best month in the strong colour. */
function Months({ data }: { data: YearInReview }) {
    const max = Math.max(1, ...data.sessionsByMonth);
    const best = data.bestMonth?.month;
    return (
        <Card as="section" aria-label="Month by month">
            <CardHeader title="Month by month" subtitle="Workouts per month" />
                <ol className="year-months">
                    {data.sessionsByMonth.map((n, i) => (
                        <li key={i} className={`year-month${best === i + 1 ? " best" : ""}`}>
                            <span className="year-month-value">{n}</span>
                            <span className="year-month-bar" aria-hidden><span style={{ height: `${(n / max) * 100}%` }} /></span>
                            <span className="year-month-name" aria-hidden>{monthName(i + 1)[0]}</span>
                            <span className="sr-only">{monthName(i + 1)}</span>
                        </li>
                    ))}
                </ol>
        </Card>
    );
}

/** How many records show before "See all". */
const TOP_GAINS = 3;

/** The biggest jumps first; the rest are a click away. Each opens the exercise's records. */
function Records({ prs }: { prs: YearInReview["prs"] }) {
    const navigate = useNavigate();
    const [all, setAll] = useState(false);
    const gains = useMemo(() => {
        const credible = biggestGains(prs);
        return [...credible, ...prs.filter(p => !credible.includes(p))];
    }, [prs]);
    const shown = all ? gains : gains.slice(0, TOP_GAINS);

    return (
        <Card as="section" aria-label="Personal records">
            <CardHeader title="Personal records" subtitle={prs.length > TOP_GAINS && !all ? "Your biggest gains" : undefined} />
            {prs.length === 0
                ? <EmptyState icon={<Trophy size={18} />}>No new records this year.</EmptyState>
                : (
                    <ListCard label="Records" flat>
                        {shown.map(p => (
                            <ListCardItem
                                key={p.exerciseId}
                                onClick={() => navigate(metricPath("lifts", p.exerciseId))}
                                trailing={<span className="year-record-value"><b>{formatNumber(p.weightKg)} kg</b><span>{signed(p.weightKg - p.previousBestKg)} kg</span></span>}
                            >
                                <span className="year-record-name">{p.exerciseName}</span>
                                <span className="year-record-date">{shortDate(p.date)}</span>
                            </ListCardItem>
                        ))}
                    </ListCard>
                )}
            {prs.length > TOP_GAINS && (
                <div className="year-records-more">
                    <Button variant="link" onClick={() => setAll(a => !a)} aria-expanded={all}>{all ? "Show fewer" : `See all ${prs.length}`}</Button>
                </div>
            )}
        </Card>
    );
}

interface Fact { label: string; value: string; caption?: string }

function Highlights({ facts }: { facts: Fact[] }) {
    return (
        <Card as="section" aria-label="Highlights">
            <CardHeader title="Highlights" />
            {facts.length === 0
                ? <p className="review-empty">Nothing to highlight yet.</p>
                : <StatGrid stats={facts.map(f => ({ label: f.label, value: f.value, note: f.caption }))} />}
        </Card>
    );
}

/** The summary card as a picture, shown before you save it. It holds totals and exercise names only: no maps, routes or places. */
function ShareImage({ data, showCardio }: { data: YearInReview; showCardio: boolean }) {
    const [image, setImage] = useState<{ blob: Blob; url: string } | "failed" | null>(null);
    const [status, setStatus] = useState<string | null>(null);
    const canShare = typeof navigator !== "undefined" && typeof navigator.canShare === "function";
    const card = useMemo(() => buildShareCard(data, { showCardio }), [data, showCardio]);

    useEffect(() => {
        let cancelled = false;
        let url: string | undefined;
        renderShareCardPng(card)
            .then(blob => {
                if (cancelled) return;
                url = URL.createObjectURL(blob);
                setImage({ blob, url });
            })
            .catch(() => { if (!cancelled) setImage("failed"); });
        return () => { cancelled = true; if (url) URL.revokeObjectURL(url); };
    }, [card]);

    if (image === "failed") return null;
    const name = `bloom-${data.year}.png`;

    function save() {
        if (!image || image === "failed") return;
        const a = document.createElement("a");
        a.href = image.url;
        a.download = name;
        a.click();
        setStatus("Image saved.");
    }

    async function share() {
        if (!image || image === "failed") return;
        const file = new File([image.blob], name, { type: "image/png" });
        if (!navigator.canShare?.({ files: [file] })) return save();
        try {
            await navigator.share({ files: [file], title: card.title });
        } catch (e) {
            if ((e as Error).name !== "AbortError") setStatus("Couldn't share it. Save the image instead.");
        }
    }

    return (
        <Card as="section" aria-label="Share your year">
            <CardHeader title="Share your year" subtitle="No maps, places or body weight on it" />
            <div className="year-share">
                {image
                    ? <img className="year-share-image" src={image.url} width={1080} height={1350} alt={`${card.title}: ${card.subtitle}`} />
                    : <Skeleton height="auto" radius="var(--radius-lg)" className="year-share-image" />}
                <div className="year-share-actions">
                    <span role="status">{status}</span>
                    {canShare && <Button icon={<Share2 size={14} />} disabled={!image} onClick={share}>Share</Button>}
                    <Button variant="primary" icon={<Download size={14} />} disabled={!image} onClick={save}>Save image</Button>
                </div>
            </div>
        </Card>
    );
}

/** A change only says something when there was something to change from: +7,638% is noise. */
const MAX_CHANGE = 300;
function change(now: number, before: number): number | undefined {
    const pct = percentChange(now, before);
    return pct !== undefined && Math.abs(pct) <= MAX_CHANGE ? pct : undefined;
}

function YearContent({ data }: { data: YearInReview }) {
    const { preferences } = usePreferences();
    const showCardio = preferences.modules.cardio;
    const showHealth = preferences.modules.healthData;
    const showGoals = preferences.modules.goals;
    const showWeight = !preferences.privacy.hideSensitiveNumbers;

    const { current: cur, previous: prev, year } = data;
    const hasPrev = prev.sessions > 0;
    const when = year === new Date().getFullYear() ? `by now in ${year - 1}` : `in ${year - 1}`;
    const cmp = (before: number, fmt: (n: number) => string = formatNumber) => hasPrev ? against(fmt(before), null, when) : undefined;

    if (cur.sessions === 0) {
        return (
            <div className="review-body">
                <EmptyState variant="block" icon={<Sprout size={20} />} action={<Button variant="soft" to="/logbook">Open the logbook</Button>}>Nothing logged in {year}.</EmptyState>
            </div>
        );
    }

    const facts: Fact[] = [];
    if (data.longestStreak.days > 0) {
        const range = data.longestStreak.from && data.longestStreak.to ? `${shortDate(data.longestStreak.from)} to ${shortDate(data.longestStreak.to)}` : undefined;
        facts.push({ label: "Longest streak", value: `${data.longestStreak.days} ${data.longestStreak.days === 1 ? "day" : "days"} in a row`, caption: range });
    }
    if (data.bestMonth) facts.push({ label: "Best month", value: monthName(data.bestMonth.month), caption: `${data.bestMonth.sessions} ${data.bestMonth.sessions === 1 ? "workout" : "workouts"}` });
    if (showGoals && data.goalWeeks && data.goalWeeks.weeks > 0)
        facts.push({ label: "Weeks on goal", value: `${data.goalWeeks.weeksReached} of ${data.goalWeeks.weeks}`, caption: `${data.goalWeeks.weeklyActiveDays} workout days a week` });
    if (showHealth && cur.health.avgSleepMinutes !== null)
        facts.push({ label: "Sleep per night", value: formatMinutes(cur.health.avgSleepMinutes), caption: "average over the year" });
    if (showWeight && cur.health.weightKg !== null)
        facts.push({
            label: "Weight",
            value: `${formatNumber(cur.health.weightKg)} kg`,
            caption: cur.health.weightChangeKg === null ? "last weigh-in" : `${signed(cur.health.weightChangeKg, 1)} kg over the year`,
        });

    return (
        <div className="review-body">
            <Card as="section" className="year-hero" aria-labelledby="year-hero-title">
                <Sprout size={28} aria-hidden className="year-hero-icon" />
                <p className="year-hero-kicker">Your {year} in bloom</p>
                <h2 id="year-hero-title" className="year-hero-title">
                    <span className="year-hero-number">{formatNumber(cur.sessions, 0)}</span> {cur.sessions === 1 ? "workout" : "workouts"}
                </h2>
                <p className="year-hero-text">
                    You trained on {formatNumber(cur.activeDays, 0)} {cur.activeDays === 1 ? "day" : "days"}
                    {data.longestStreak.days > 1 && <>, with {data.longestStreak.days} in a row at your best</>}
                    {data.prs.length > 0 && <> and set {data.prs.length} personal {data.prs.length === 1 ? "record" : "records"}</>}.
                </p>
            </Card>

            <div className="review-tiles">
                {cur.volumeKg > 0 && (
                    <ReviewTile label="Lifted" value={formatKg(cur.volumeKg)} change={change(cur.volumeKg, prev.volumeKg)} caption={cmp(prev.volumeKg, formatKg)} />
                )}
                {data.trainingMinutes > 0 && (
                    <ReviewTile label="Time trained" value={trainedTime(data)} caption={cur.sets > 0 ? "at 3 minutes a strength set" : undefined} />
                )}
                {showCardio && cur.cardio.distanceKm > 0 && (
                    <ReviewTile label="Distance" value={formatNumber(cur.cardio.distanceKm)} unit="km" change={change(cur.cardio.distanceKm, prev.cardio.distanceKm)} caption={cmp(prev.cardio.distanceKm, n => `${formatNumber(n)} km`)} />
                )}
                <ReviewTile label="Working sets" value={formatNumber(cur.sets, 0)} change={change(cur.sets, prev.sets)} caption={cmp(prev.sets)} />
            </div>

            <Heatmap year={year} data={data} />

            <div className="review-grid">
                <div className="review-stack">
                    <TopExercises data={data} />
                    <Months data={data} />
                </div>
                <div className="review-stack">
                    <Records prs={data.prs} />
                    <Highlights facts={facts} />
                    <ShareImage data={data} showCardio={showCardio} />
                </div>
            </div>
        </div>
    );
}

function YearInReviewPage() {
    const { year: param } = useParams();
    const { loaded } = usePreferences();
    const navigate = useNavigate();
    const thisYear = new Date().getFullYear();
    const year = Number(param);
    const valid = /^\d{4}$/.test(param ?? "") && year >= MIN_YEAR && year <= thisYear;

    const [result, setResult] = useState<{ year: number; data?: YearInReview; error?: string } | null>(null);
    const [attempt, setAttempt] = useState(0);
    useEffect(() => {
        if (!valid) return;
        let cancelled = false;
        getYearInReview(year)
            .then(data => { if (!cancelled) setResult({ year, data }); })
            .catch(() => { if (!cancelled) setResult({ year, error: "Couldn't load your year." }); });
        return () => { cancelled = true; };
    }, [valid, year, attempt]);
    const settled = result?.year === year ? result : null;

    // A made-up or future year in the address bar lands on this year.
    if (!valid) return <Navigate to={`/year/${thisYear}`} replace />;

    return (
        <div className="review-page year-page">
            <HeaderComponent
                title={`${year} in review`}
                subtitle={year === thisYear ? "Your year so far" : "Your year in training"}
                action={
                    <PeriodSwitcher unit="year" value={String(year)}
                        onPrevious={() => navigate(`/year/${year - 1}`, { replace: true })} previousDisabled={year <= MIN_YEAR}
                        onNext={() => navigate(`/year/${year + 1}`, { replace: true })} nextDisabled={year >= thisYear} />
                }
            />
            {settled?.error && <LoadFailed onRetry={() => { setResult(null); setAttempt(a => a + 1); }}>{settled.error}</LoadFailed>}
            {settled?.data && loaded ? <YearContent data={settled.data} /> : !settled?.error && <YearSkeleton />}
        </div>
    );
}

export default YearInReviewPage;
