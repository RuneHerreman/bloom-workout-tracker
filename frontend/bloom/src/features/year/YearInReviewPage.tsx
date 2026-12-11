import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import { ChevronLeft, ChevronRight, Download, Share2, Sprout, Trophy } from "lucide-react";
import ChangeArrow from "../../components/ui/ChangeArrow.tsx";
import HeaderComponent from "../../components/general/HeaderComponent.tsx";
import Skeleton from "../../components/general/Skeleton.tsx";
import Button from "../../components/general/ButtonComponent.tsx";
import GeneralWidget from "../dashboard/components/GeneralWidget.tsx";
import WidgetHeader from "../dashboard/components/WidgetHeader.tsx";
import { usePreferences } from "../../context/PreferencesContext.tsx";
import { against, formatKg, formatMinutes, formatNumber, percentChange, signed } from "../review/format.ts";
import { getYearInReview, type YearInReview } from "./api.ts";
import { buildHeatmap } from "./heatmap.ts";
import { buildShareCard, monthName, renderShareCardPng } from "./shareCard.ts";
import "../../assets/css/review-shared.css";
import "./year.css";

const MIN_YEAR = 2000;
const WEEKDAY_LABELS = ["Mon", "", "Wed", "", "Fri", "", ""];
const shortDate = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short" });

interface TileProps { label: string; value: string; unit?: string; change?: number; caption: ReactNode }

function Tile({ label, value, unit, change, caption }: TileProps) {
    return (
        <div className="review-tile">
            <span className="review-tile-label">{label}</span>
            <div className="review-tile-value">{value}{unit && <span className="review-tile-unit">{unit}</span>}</div>
            <p className="review-tile-caption">
                {change !== undefined && <span className="review-change"><ChangeArrow change={change} />{Math.abs(change)}%</span>}
                {caption}
            </p>
        </div>
    );
}

function YearSkeleton() {
    return (
        <div className="review-body" role="status" aria-label="Loading your year">
            <Skeleton height="11rem" radius="var(--widget-border-radius)" />
            <div className="review-tiles">
                {[0, 1, 2, 3].map(i => (
                    <div key={i} className="review-tile">
                        <Skeleton width="6rem" height="0.6rem" />
                        <Skeleton width="4rem" height="1.6rem" />
                        <Skeleton width="8rem" height="0.6rem" />
                    </div>
                ))}
            </div>
            <Skeleton height="12rem" radius="var(--widget-border-radius)" />
        </div>
    );
}

/** Every day of the year as a small square, darker the more you trained. */
function Heatmap({ year, data }: { year: number; data: YearInReview }) {
    const map = useMemo(() => buildHeatmap(year, data.activeDays), [year, data.activeDays]);
    const monthAt = new Map(map.months.map(m => [m.week, m.month]));
    const days = data.current.activeDays;

    return (
        <GeneralWidget
            header={<WidgetHeader title="Your year, day by day" subtitle={`${formatNumber(days, 0)} days with a workout`} />}
            content={
                <>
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
                </>
            }
        />
    );
}

function TopExercises({ data }: { data: YearInReview }) {
    const max = Math.max(1, ...data.topExercises.map(e => e.sessions));
    return (
        <GeneralWidget
            header={<WidgetHeader title="Top exercises" subtitle="Most sessions this year" />}
            content={data.topExercises.length === 0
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
        />
    );
}

/** Sessions per month, the best month in the strong colour. */
function Months({ data }: { data: YearInReview }) {
    const max = Math.max(1, ...data.sessionsByMonth);
    const best = data.bestMonth?.month;
    return (
        <GeneralWidget
            header={<WidgetHeader title="Month by month" subtitle="Workouts per month" />}
            content={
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
            }
        />
    );
}

function Records({ prs }: { prs: YearInReview["prs"] }) {
    return (
        <GeneralWidget
            header={<WidgetHeader title="Personal records" subtitle="Each exercise's heaviest set, in the order you set them" />}
            content={prs.length === 0
                ? <p className="review-empty"><Trophy size={16} aria-hidden /> No new records this year.</p>
                : (
                    <ol className="year-timeline">
                        {prs.map(p => (
                            <li key={p.exerciseId} className="year-timeline-row">
                                <span className="year-timeline-date">{shortDate(p.date)}</span>
                                <span className="year-timeline-name">{p.exerciseName}</span>
                                <span className="year-timeline-weight">{formatNumber(p.weightKg)} kg</span>
                                <span className="year-timeline-meta">{signed(p.weightKg - p.previousBestKg)} kg on {formatNumber(p.previousBestKg)} kg</span>
                            </li>
                        ))}
                    </ol>
                )}
        />
    );
}

interface Fact { label: string; value: string; caption?: string }

function Highlights({ facts }: { facts: Fact[] }) {
    return (
        <GeneralWidget
            header={<WidgetHeader title="Highlights" />}
            content={facts.length === 0
                ? <p className="review-empty">Nothing to highlight yet.</p>
                : (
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
        />
    );
}

/** Saves the summary card as a picture. It holds totals and exercise names only: no maps, routes or places. */
function ShareImage({ data, showCardio }: { data: YearInReview; showCardio: boolean }) {
    const [busy, setBusy] = useState(false);
    const [status, setStatus] = useState<string | null>(null);
    const canShare = typeof navigator !== "undefined" && typeof navigator.canShare === "function";

    async function make(share: boolean) {
        setBusy(true);
        setStatus(null);
        try {
            const blob = await renderShareCardPng(buildShareCard(data, { showCardio }));
            const file = new File([blob], `bloom-${data.year}.png`, { type: "image/png" });
            if (share && navigator.canShare?.({ files: [file] })) {
                await navigator.share({ files: [file], title: `My ${data.year} on Bloom` });
                setStatus("Shared.");
            } else {
                const url = URL.createObjectURL(blob);
                const a = document.createElement("a");
                a.href = url;
                a.download = file.name;
                a.click();
                setTimeout(() => URL.revokeObjectURL(url), 1000);
                setStatus("Image saved.");
            }
        } catch (e) {
            if ((e as Error).name !== "AbortError") setStatus("Couldn't make the image. Try again.");
        } finally {
            setBusy(false);
        }
    }

    return (
        <GeneralWidget
            header={<WidgetHeader title="Share your year" subtitle="A picture with your totals" />}
            content={
                <div className="year-share">
                    <p className="year-share-text">Your totals and top exercises on one card. It never includes maps, routes or places{canShare ? "" : ", and nothing leaves your device"}.</p>
                    <div className="year-share-actions">
                        <Button text={busy ? "Making image…" : "Save image"} style="green" icon={<Download size={14} />} disabled={busy} onClick={() => make(false)} />
                        {canShare && <Button text="Share" style="white" icon={<Share2 size={14} />} disabled={busy} onClick={() => make(true)} />}
                    </div>
                    <p className="year-share-status" role="status">{status}</p>
                </div>
            }
        />
    );
}

function YearContent({ data }: { data: YearInReview }) {
    const { preferences } = usePreferences();
    const showCardio = preferences.modules.cardio;
    const showHealth = preferences.modules.healthData;
    const showGoals = preferences.modules.goals;
    const showWeight = !preferences.privacy.hideSensitiveNumbers;

    const { current: cur, previous: prev, year } = data;
    const hasPrev = prev.sessions > 0;
    const cmp = (before: number, fmt: (n: number) => string = formatNumber) => hasPrev ? against(fmt(before), null, `in ${year - 1}`) : "first year on record";

    if (cur.sessions === 0) {
        return (
            <div className="review-body">
                <section className="year-hero" aria-labelledby="year-hero-title">
                    <Sprout size={28} aria-hidden className="year-hero-icon" />
                    <h2 id="year-hero-title" className="year-hero-title">Nothing logged in {year}</h2>
                    <p className="year-hero-text">Log a workout and your year starts to fill in here.</p>
                    <Link to="/logbook" className="review-link">Open the logbook</Link>
                </section>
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
            <section className="year-hero" aria-labelledby="year-hero-title">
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
            </section>

            <div className="review-tiles">
                {cur.volumeKg > 0 && (
                    <Tile label="Lifted" value={formatKg(cur.volumeKg)} change={percentChange(cur.volumeKg, prev.volumeKg)} caption={cmp(prev.volumeKg, formatKg)} />
                )}
                {data.trainingMinutes > 0 && (
                    <Tile label="Time logged" value={formatMinutes(data.trainingMinutes)} caption="from set durations" />
                )}
                {showCardio && cur.cardio.distanceKm > 0 && (
                    <Tile label="Distance" value={formatNumber(cur.cardio.distanceKm)} unit="km" change={percentChange(cur.cardio.distanceKm, prev.cardio.distanceKm)} caption={cmp(prev.cardio.distanceKm, n => `${formatNumber(n)} km`)} />
                )}
                <Tile label="Working sets" value={formatNumber(cur.sets, 0)} change={percentChange(cur.sets, prev.sets)} caption={cmp(prev.sets)} />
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
            <p className="review-foot">Days are counted in UTC. {year - 1 >= MIN_YEAR && "Comparisons are with the stretch of equal length right before the year."}</p>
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
    useEffect(() => {
        if (!valid) return;
        let cancelled = false;
        getYearInReview(year)
            .then(data => { if (!cancelled) setResult({ year, data }); })
            .catch(() => { if (!cancelled) setResult({ year, error: "Couldn't load this review." }); });
        return () => { cancelled = true; };
    }, [valid, year]);
    const settled = result?.year === year ? result : null;

    // A made-up or future year in the address bar lands on this year.
    if (!valid) return <Navigate to={`/year/${thisYear}`} replace />;

    return (
        <div className="review-page year-page">
            <HeaderComponent
                title={`${year} in review`}
                subtitle={year === thisYear ? "Your year so far" : "Your year in training"}
                action={
                    <div className="review-week-switch" role="group" aria-label="Choose year">
                        <button type="button" onClick={() => navigate(`/year/${year - 1}`)} disabled={year <= MIN_YEAR} aria-label="Previous year"><ChevronLeft size={16} /></button>
                        <span className="review-week-label" aria-live="polite">{year}</span>
                        <button type="button" onClick={() => navigate(`/year/${year + 1}`)} disabled={year >= thisYear} aria-label="Next year"><ChevronRight size={16} /></button>
                    </div>
                }
            />
            {settled?.error && <div className="error-banner" style={{ margin: "0 2rem" }}>{settled.error}</div>}
            {settled?.data && loaded ? <YearContent data={settled.data} /> : !settled?.error && <YearSkeleton />}
        </div>
    );
}

export default YearInReviewPage;
