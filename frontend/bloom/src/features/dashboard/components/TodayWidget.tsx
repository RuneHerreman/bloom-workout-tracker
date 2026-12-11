import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import GeneralWidget from "./GeneralWidget.tsx";
import WidgetHeader from "./WidgetHeader.tsx";
import UpNext from "./UpNext.tsx";
import InfoHint from "../../../components/general/InfoHint.tsx";
import Skeleton from "../../../components/general/Skeleton.tsx";
import { useFeature } from "../../../context/PreferencesContext.tsx";
import { localToday } from "../../body/api.ts";
import { getHealthDay, getReadiness, type HealthData, type ReadinessData } from "../../health/api.ts";
import { metricPath } from "../../insights/metrics.ts";
import { HEADLINES, hasToday, readinessReasons, todayFacts } from "../today.ts";
import type { UpNext as UpNextData } from "../transforms.ts";

/** The notes that say nothing is going on: left out, so the ones that matter stand out. */
const QUIET = new Set(["normal", "week normal", "last night", "so far"]);
/** The direction that's bad news for recovery, per number. */
const WORSE: Record<string, string> = { Sleep: "below", HRV: "below", "Resting heart rate": "above" };

/** Recovery against your own baseline, then last night and steps so far; the reasons are one tap away. */
function TodayHealth() {
    const today = localToday();
    const [data, setData] = useState<{ day: HealthData | null; readiness: ReadinessData | null } | null>(null);
    const [failed, setFailed] = useState(false);

    useEffect(() => {
        let live = true;
        // The server answers null for readiness when a setting hides it. One failing doesn't take the other along.
        Promise.allSettled([getHealthDay(today), getReadiness(today)]).then(([day, readiness]) => {
            if (!live) return;
            setFailed(day.status === "rejected" && readiness.status === "rejected");
            setData({
                day: day.status === "fulfilled" ? day.value : null,
                readiness: readiness.status === "fulfilled" ? readiness.value : null,
            });
        });
        return () => { live = false; };
    }, [today]);

    if (!data) return <div className="today-health"><Skeleton height="5rem" radius="var(--radius-md)" /></div>;
    if (failed) return <p className="today-empty">Couldn't load today's health data.</p>;

    const { readiness } = data;
    const facts = todayFacts(data.day, readiness);
    const anything = hasToday(facts);
    if (!anything && (!readiness || readiness.state === "NoData")) {
        return (
            <p className="today-empty">
                No sleep, recovery or steps yet. <Link to="/profile/apps" className="widget-link">Connect an app</Link>
            </p>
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
function TodayWidget({ next, hasTemplates }: { next: UpNextData | null; hasTemplates: boolean }) {
    const health = useFeature("healthData");
    return (
        <GeneralWidget
            className="today-widget"
            header={<WidgetHeader title="Today" />}
            content={
                <div className="today">
                    {health && <TodayHealth />}
                    <UpNext next={next} hasTemplates={hasTemplates} />
                </div>
            }
        />
    );
}

export default TodayWidget;
