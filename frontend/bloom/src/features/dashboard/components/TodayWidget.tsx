import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import GeneralWidget from "./GeneralWidget.tsx";
import WidgetHeader from "./WidgetHeader.tsx";
import UpNext from "./UpNext.tsx";
import Skeleton from "../../../components/general/Skeleton.tsx";
import { useFeature } from "../../../context/PreferencesContext.tsx";
import { localToday } from "../../body/api.ts";
import { getHealthDay, getReadiness, type HealthData, type ReadinessData } from "../../health/api.ts";
import { HEADLINES, hasToday, readinessReasons, todayFacts } from "../today.ts";
import type { UpNext as UpNextData } from "../transforms.ts";

/** Recovery against your own baseline, with the reasons, then last night and steps so far. */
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

    if (!data) return <Skeleton height="5rem" radius="var(--radius-md)" />;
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
        <>
            {readiness && (
                <div className="today-readiness">
                    <p className={`today-state ${readiness.state.toLowerCase()}`}>
                        {HEADLINES[readiness.state]}
                        {readiness.baseline === "Provisional" && <span className="today-provisional">provisional</span>}
                    </p>
                    <ul className="today-reasons">
                        {readinessReasons(readiness).map(r => <li key={r}>{r}</li>)}
                    </ul>
                </div>
            )}
            <dl className="today-facts">
                {facts.map(f => (
                    <div key={f.label}>
                        <dt>{f.label}</dt>
                        <dd className="today-value">{f.value ?? "—"}</dd>
                        <dd className="today-note">{f.note}</dd>
                    </div>
                ))}
            </dl>
        </>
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
