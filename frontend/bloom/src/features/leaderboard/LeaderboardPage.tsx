import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Trophy, Sprout, Flame, CalendarDays, Dumbbell, EyeOff } from "lucide-react";
import HeaderComponent from "../../components/general/HeaderComponent.tsx";
import InfoHint from "../../components/general/InfoHint.tsx";
import Skeleton from "../../components/general/Skeleton.tsx";
import Card from "../../components/ui/Card.tsx";
import Chip from "../../components/ui/Chip.tsx";
import ListCard, { ListCardItem } from "../../components/ui/ListCard.tsx";
import StatGrid from "../../components/ui/StatGrid.tsx";
import Button from "../../components/ui/Button.tsx";
import EmptyState from "../../components/ui/EmptyState.tsx";
import LoadFailed from "../../components/ui/LoadFailed.tsx";
import PeriodSwitcher from "../../components/ui/PeriodSwitcher.tsx";
import Sheet from "../../components/ui/Sheet.tsx";
import Segmented from "../../components/general/Segmented.tsx";
import { formatKg, formatNumber } from "../review/format.ts";
import { getLeaderboard, metricValue, METRICS, type Leaderboard, type LeaderboardEntry, type LeaderboardMetric } from "./api.ts";
import { useFeature } from "../../context/PreferencesContext.tsx";
import ModuleOffPage from "../../components/general/ModuleOffPage.tsx";
import "./leaderboard.css";
import { locale } from "../../i18n/index.ts";

interface Ranked extends LeaderboardEntry {
    rank: number;
    value: number;
}

const METRIC_ICONS = { volume: Dumbbell, prs: Flame, days: CalendarDays } as const;

const PODIUM = 3;

const formatValue = (value: number, metric: LeaderboardMetric) => metric === "volume" ? formatKg(value) : formatNumber(value, 0);

function monthLabel(year: number, month: number): string {
    return new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString(locale(), { month: "long", year: "numeric", timeZone: "UTC" });
}

const monthOnly = (year: number, month: number) =>
    new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString(locale(), { month: "long", timeZone: "UTC" });

/** Everything the leaderboard shares about one person this month, with their place in each ranking. */
function PersonStats({ person, entries }: { person: LeaderboardEntry; entries: LeaderboardEntry[] }) {
    const place = (metric: LeaderboardMetric) => {
        const { ranked } = rank(entries, metric);
        const own = ranked.find(e => e.username === person.username);
        return own && ranked.length > 1 ? `#${own.rank} of ${ranked.length}` : undefined;
    };
    return (
        <div className="lb-person">
            <StatGrid stats={[
                { label: "Volume", value: formatValue(person.totalVolumeKg, "volume"), note: place("volume") },
                { label: "New PRs", value: person.newPrs, note: place("prs") },
                { label: "Active days", value: person.activeDays, note: place("days") },
                { label: "Workouts", value: person.workouts },
            ]} />
            {person.isCurrentUser && <div className="lb-person-more"><Button variant="soft" to="/insights/lifts?show=heaviest">See your records</Button></div>}
        </div>
    );
}

/** Competition ranking (1, 1, 3) over users with activity; inactive users are split out. */
function rank(entries: LeaderboardEntry[], metric: LeaderboardMetric): { ranked: Ranked[]; idle: LeaderboardEntry[] } {
    const active = entries
        .map(e => ({ ...e, value: metricValue(e, metric) }))
        .filter(e => e.value > 0)
        .sort((a, b) => b.value - a.value || a.username.localeCompare(b.username));
    const ranked: Ranked[] = [];
    active.forEach((e, i) => {
        const prev = ranked[i - 1];
        ranked.push({ ...e, rank: prev && prev.value === e.value ? prev.rank : i + 1 });
    });
    const idle = entries.filter(e => metricValue(e, metric) <= 0);
    return { ranked, idle };
}

function Initial({ name, size = "md" }: { name: string; size?: "md" | "lg" }) {
    return <span className={`lb-avatar lb-avatar-${size}`} aria-hidden>{name.charAt(0).toUpperCase()}</span>;
}

function LeaderboardContent() {
    const now = new Date();
    const current = { year: now.getUTCFullYear(), month: now.getUTCMonth() + 1 };
    const [period, setPeriod] = useState(current);
    const [metric, setMetric] = useState<LeaderboardMetric>("volume");
    // The result remembers which month it belongs to, so switching months shows
    // the skeleton immediately without resetting state inside the effect.
    const [result, setResult] = useState<{ key: string; data?: Leaderboard; error?: string } | null>(null);
    const periodKey = `${period.year}-${period.month}`;
    const settled = result?.key === periodKey ? result : null;
    const data = settled?.data ?? null;
    const error = settled?.error ?? null;

    const [attempt, setAttempt] = useState(0);
    const [open, setOpen] = useState<LeaderboardEntry | null>(null);
    const anchor = useRef<HTMLElement | null>(null);
    function show(e: LeaderboardEntry, from: HTMLElement) {
        anchor.current = from;
        setOpen(e);
    }

    const isCurrentMonth = period.year === current.year && period.month === current.month;

    useEffect(() => {
        let cancelled = false;
        const key = `${period.year}-${period.month}`;
        getLeaderboard(period.year, period.month)
            .then(d => { if (!cancelled) setResult({ key, data: d }); })
            .catch(() => { if (!cancelled) setResult({ key, error: "Couldn't load the leaderboard." }); });
        return () => { cancelled = true; };
    }, [period.year, period.month, attempt]);

    function shift(delta: number) {
        setPeriod(p => {
            const d = new Date(Date.UTC(p.year, p.month - 1 + delta, 1));
            return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1 };
        });
    }

    const { ranked, idle } = useMemo(() => rank(data?.entries ?? [], metric), [data, metric]);
    // A podium takes three people; with fewer the list says it all.
    const podium = ranked.length >= PODIUM ? ranked.slice(0, PODIUM) : [];
    const listed = ranked.slice(podium.length);
    const max = ranked[0]?.value ?? 0;
    const me = ranked.find(e => e.isCurrentUser);
    const meIdle = idle.find(e => e.isCurrentUser);
    const ahead = me ? ranked.filter(e => e.value > me.value).at(-1) : undefined;
    const metricInfo = METRICS.find(m => m.value === metric)!;
    // Only your own entry can be hidden; it's shown to you alone.
    const hidden = data?.entries.some(e => e.isCurrentUser && e.isHidden) ?? false;

    const totals = useMemo(() => (data?.entries ?? []).reduce(
        (t, e) => ({ volume: t.volume + e.totalVolumeKg, prs: t.prs + e.newPrs, workouts: t.workouts + e.workouts }),
        { volume: 0, prs: 0, workouts: 0 }
    ), [data]);

    return (
        <div className="leaderboard-page">
            <HeaderComponent
                title="Leaderboard"
                action={
                    <PeriodSwitcher unit="month" value={monthLabel(period.year, period.month)} onPrevious={() => shift(-1)} onNext={() => shift(1)} nextDisabled={isCurrentMonth} />
                }
            />

            <div className="lb-body">
                <div className="lb-toolbar">
                    <Segmented label="Ranking metric" value={metric} onChange={setMetric} options={METRICS.map(m => {
                        const Icon = METRIC_ICONS[m.value];
                        return { value: m.value, label: <span className="lb-tab"><Icon size={14} aria-hidden /> {m.label}</span> };
                    })} />
                    <span className="lb-toolbar-hint">
                        {metricInfo.describe}
                        <InfoHint title="How it's scored" label="How the leaderboard is scored">
                            <ul className="info-hint-scale">
                                <li><b>Volume</b> reps × weight, warm-ups excluded, lbs converted to kg</li>
                                <li><b>New PRs</b> beat your best from any earlier month</li>
                                <li><b>Active days</b> distinct days you logged a workout</li>
                            </ul>
                            <p>Sets over 1,000 kg count as a typo and don't score. Only usernames and totals are shared.</p>
                        </InfoHint>
                    </span>
                </div>

                {error && <LoadFailed onRetry={() => { setResult(null); setAttempt(a => a + 1); }}>{error}</LoadFailed>}

                {hidden && (
                    <Card className="lb-hidden-hint" role="note">
                        <EyeOff size={16} aria-hidden />
                        <p>
                            <b>You're hidden from the leaderboard.</b> Other users can't see you; your standing below is only visible to you.{" "}
                            <Link to="/profile/preferences#privacy">Change in Profile</Link>
                        </p>
                    </Card>
                )}

                {!data && !error ? (
                    <div className="lb-skeleton" role="status" aria-label="Loading leaderboard">
                        <div className="lb-podium">
                            {[1, 0, 2].map(i => (
                                <div key={i} className={`lb-podium-slot place-${i + 1}`}>
                                    <Skeleton width="3rem" height="3rem" radius="50%" />
                                    <Skeleton width="5rem" height="0.8rem" />
                                    <Skeleton width="100%" height={`${[7, 5, 4][i]}rem`} radius="0.5rem 0.5rem 0 0" />
                                </div>
                            ))}
                        </div>
                        {[0, 1, 2, 3].map(i => <Skeleton key={i} height="3.25rem" radius="var(--radius-lg)" />)}
                    </div>
                ) : data && ranked.length === 0 ? (
                    <EmptyState variant="block" icon={<Sprout size={20} />} action={isCurrentMonth && <Button variant="soft" to="/logbook">Log a workout</Button>}>
                        {metricInfo.none} in {monthOnly(period.year, period.month)}{isCurrentMonth ? " yet" : ""}.
                    </EmptyState>
                ) : data && (
                    <>
                        {ranked.length > 1 && <Card as="section" aria-label="This month together">
                            <StatGrid stats={[
                                { label: "Lifted together", value: formatValue(totals.volume, "volume") },
                                { label: "New PRs", value: totals.prs },
                                { label: "Workouts", value: totals.workouts },
                            ]} />
                        </Card>}

                        {podium.length > 0 && <ol className="lb-podium" aria-label="Top three">
                            {[1, 0, 2].map(i => {
                                const e = podium[i];
                                return (
                                    <li key={e.username} className={`lb-podium-place place-${i + 1}${e.isCurrentUser ? " me" : ""}`}>
                                        <button type="button" className="lb-podium-slot" aria-haspopup="dialog" onClick={ev => show(e, ev.currentTarget)}>
                                            {i === 0 && <Trophy size={18} className="lb-crown" aria-hidden />}
                                            <Initial name={e.username} size="lg" />
                                            <span className="lb-podium-name">{e.username}{e.isCurrentUser && <em> (you{e.isHidden ? ", hidden" : ""})</em>}</span>
                                            <span className="lb-podium-value">{formatValue(e.value, metric)}{metric !== "volume" && <small> {metricInfo.unit}</small>}</span>
                                            <span className="lb-podium-block">
                                                <span className="lb-podium-rank">{e.rank}</span>
                                            </span>
                                        </button>
                                    </li>
                                );
                            })}
                        </ol>}

                        {me && listed.includes(me) && ranked.length > PODIUM && (
                            <Card className="lb-you">
                                <span>You're <b>#{me.rank}</b> of {ranked.length}</span>
                                {ahead && (
                                    <span className="lb-you-gap">
                                        {formatValue(ahead.value - me.value, metric)}{metric !== "volume" ? ` ${metricInfo.unit}` : ""} behind {ahead.username}
                                    </span>
                                )}
                            </Card>
                        )}
                        {meIdle && (
                            <Card className="lb-you">
                                <span>{metricInfo.none} from you in {monthOnly(period.year, period.month)}{isCurrentMonth ? " yet" : ""}.</span>
                            </Card>
                        )}

                        {listed.length > 0 && <ListCard label="Ranking">
                            {listed.map(e => (
                                <ListCardItem
                                    key={e.username}
                                    onClick={ev => show(e, ev.currentTarget)}
                                    className={e.isCurrentUser ? "lb-row me" : "lb-row"}
                                    leading={<><span className={`lb-rank${e.rank <= 3 ? ` top-${e.rank}` : ""}`}>{e.rank}</span><Initial name={e.username} /></>}
                                    trailing={<span className="lb-row-value">{formatValue(e.value, metric)}{metric !== "volume" && <small> {metricInfo.unit}</small>}</span>}
                                >
                                    <span className="lb-row-name">
                                        {e.username}
                                        {e.isCurrentUser && <Chip>You</Chip>}
                                        {e.isHidden && <Chip icon={<EyeOff size={10} aria-hidden />}>Hidden</Chip>}
                                    </span>
                                    <span className="lb-bar" aria-hidden>
                                        <span style={{ width: `${max ? Math.max(4, (e.value / max) * 100) : 0}%` }} />
                                    </span>
                                    <span className="lb-row-meta">
                                        {metric !== "volume" && <span>{formatValue(e.totalVolumeKg, "volume")}</span>}
                                        {metric !== "prs" && <span>{e.newPrs} PR{e.newPrs !== 1 ? "s" : ""}</span>}
                                        {metric !== "days" && <span>{e.activeDays} active day{e.activeDays !== 1 ? "s" : ""}</span>}
                                        <span>{e.workouts} workout{e.workouts !== 1 ? "s" : ""}</span>
                                    </span>
                                </ListCardItem>
                            ))}
                        </ListCard>}

                        {idle.length > 0 && (
                            <p className="lb-idle">
                                Nothing yet: {idle.map(e => e.isCurrentUser ? `${e.username} (you${e.isHidden ? ", hidden" : ""})` : e.username).join(", ")}
                            </p>
                        )}
                    </>
                )}
            </div>
            {open && data && (
                <Sheet title={open.isCurrentUser ? "You" : open.username} subtitle={monthLabel(period.year, period.month)} anchor={anchor} onClose={() => setOpen(null)} width={22}>
                    <PersonStats person={open} entries={data.entries} />
                </Sheet>
            )}
        </div>
    );
}

/** The leaderboard, or a "turned off" page when the module is off. */
function LeaderboardPage() {
    return useFeature("leaderboard") ? <LeaderboardContent /> : <ModuleOffPage title="Leaderboard" />;
}

export default LeaderboardPage;
