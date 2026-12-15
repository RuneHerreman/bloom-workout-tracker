import { Link } from "react-router-dom";
import Card from "../../../components/ui/Card.tsx";
import CardHeader from "../../../components/ui/CardHeader.tsx";
import UpNext from "./UpNext.tsx";
import ProgramToday from "../../programs/ProgramToday.tsx";
import InfoHint from "../../../components/general/InfoHint.tsx";
import MethodLink from "../../methods/MethodLink.tsx";
import Skeleton from "../../../components/general/Skeleton.tsx";
import { useFeature } from "../../../context/PreferencesContext.tsx";
import { peekMe } from "../../auth/api.ts";
import { localToday } from "../../body/api.ts";
import { createSwrCache } from "../../../utils/swrCache.ts";
import { useSwr } from "../../../utils/useSwr.ts";
import { getHealthDay, getReadiness, type HealthData, type ReadinessData } from "../../health/api.ts";
import { metricPath } from "../../insights/metrics.ts";
import { HEADLINES, hasToday, readinessReasons, todayFacts } from "../today.ts";
import { lastDays } from "../useDashboardData.ts";
import type { UpNext as UpNextData } from "../transforms.ts";

/** The notes that say nothing is going on: left out, so the ones that matter stand out. */
const QUIET = new Set(["normal", "week normal", "last night", "so far"]);
/** The direction that's bad news for recovery, per number. */
const WORSE: Record<string, string> = { Sleep: "below", HRV: "below", "Resting heart rate": "above" };

interface TodayHealthData { day: HealthData | null; readiness: ReadinessData | null; before: HealthData | null }

/** The last answer per user: shown at once on a return visit, refreshed behind it, dropped by any write. */
const todayCache = createSwrCache<TodayHealthData>("dashboard-today-health");

/** Final height of the health half while it loads, so the card never grows when the numbers land. */
const HEALTH_HEIGHT = "4.875rem";

/** Recovery against your own baseline, then last night and steps so far; the reasons are one tap away. */
function TodayHealth() {
    const today = localToday();
    // The server answers null for readiness when a setting hides it. One failing doesn't take the other along.
    const { data, failed } = useSwr<TodayHealthData>(todayCache, peekMe()?.id, async () => {
        const [day, readiness, before] = await Promise.allSettled([getHealthDay(today), getReadiness(today), getHealthDay(lastDays(2, today)[0])]);
        if (day.status === "rejected" && readiness.status === "rejected") throw new Error("health");
        return { day: day.status === "fulfilled" ? day.value : null, readiness: readiness.status === "fulfilled" ? readiness.value : null, before: before.status === "fulfilled" ? before.value : null };
    }, [today]);

    if (!data && !failed) return <div className="today-health"><Skeleton delayed height={HEALTH_HEIGHT} radius="var(--radius-md)" /></div>;
    if (!data) return <p className="today-empty">Couldn't load today's health data.</p>;

    const { readiness } = data;
    const facts = todayFacts(data.day, readiness, data.before);
    const anything = hasToday(facts);
    if (!anything && (!readiness || readiness.state === "NoData")) {
        return (
            <p className="today-empty">
                No sleep, recovery or steps yet. <Link to="/profile/connections" className="widget-link">Connect an app</Link>
            </p>
        );
    }

    // While the baseline builds there's nothing to judge yet: one line with when it starts and what's in, not four
    // tiles of "baseline: day 10 of 14" and "not in yet".
    if (readiness?.state === "Building") {
        const most = Math.max(0, ...readiness.signals.filter(s => s.baseline === "Building").map(s => s.days ?? 0));
        const left = Math.max(1, 14 - most);
        const known = facts.filter(f => f.value != null);
        return (
            <div className="today-health">
                <p className="today-building">
                    <span className="today-building-when">Readiness in {left} {left === 1 ? "day" : "days"}</span>
                    {known.map(f => (
                        <span key={f.label} className="today-building-fact">
                            {f.label === "Resting heart rate" ? "Resting HR" : f.label} <b>{f.value}</b>
                        </span>
                    ))}
                </p>
            </div>
        );
    }

    return (
        <div className="today-health">
            {readiness && (
                <div className="today-readiness">
                    <p className={`today-state ${readiness.state.toLowerCase()}`}>
                        {HEADLINES[readiness.state]}
                        {readiness.baseline === "Provisional" && <span className="today-provisional">provisional</span>}
                    </p>
                    <InfoHint label="Why?" size={16}>
                        <ul className="today-reasons">
                            {readinessReasons(readiness).map(r => <li key={r}>{r}</li>)}
                        </ul>
                        <MethodLink to="readiness" />
                    </InfoHint>
                </div>
            )}
            <dl className="today-facts">
                {facts.map(f => {
                    const worse = WORSE[f.label] != null && f.note.endsWith(`${WORSE[f.label]} normal`);
                    return (
                        <div key={f.label} className={worse ? "flagged" : undefined}>
                            <dt>{f.label === "Resting heart rate" ? "Resting HR" : f.label}</dt>
                            <dd className="today-value">
                                {f.label === "Sleep" && f.value != null
                                    ? <Link to={metricPath("sleep")} className="today-fact-link" aria-label={`Sleep, ${f.value}: open sleep insights`}>{f.value}</Link>
                                    : (f.value ?? "—")}
                            </dd>
                            {!QUIET.has(f.note) && <dd className="today-note">{f.note.replace(/^week /, "")}</dd>}
                        </div>
                    );
                })}
            </dl>
        </div>
    );
}

/** The morning card (#79): how recovered you look, last night, steps so far and the workout to start. */
function TodayWidget({ next, hasTemplates, loading }: { next: UpNextData | null; hasTemplates: boolean; loading?: boolean }) {
    const health = useFeature("healthData");
    return (
        <Card className="today-widget" aria-busy={loading || undefined}>
            <CardHeader title="Today" />
            <div className="today">
                {health && <TodayHealth />}
                {loading ? <div className="up-next"><Skeleton delayed height={HEALTH_HEIGHT} radius="var(--radius-md)" /></div>
                    : <ProgramToday><UpNext next={next} hasTemplates={hasTemplates} /></ProgramToday>}
            </div>
        </Card>
    );
}

export default TodayWidget;
