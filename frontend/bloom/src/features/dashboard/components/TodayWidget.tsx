import EmptyState from "../../../components/ui/EmptyState.tsx";
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import Card from "../../../components/ui/Card.tsx";
import CardHeader from "../../../components/ui/CardHeader.tsx";
import UpNext from "./UpNext.tsx";
import ProgramToday from "../../programs/ProgramToday.tsx";
import InfoHint from "../../../components/general/InfoHint.tsx";
import MethodLink from "../../methods/MethodLink.tsx";
import Skeleton from "../../../components/general/Skeleton.tsx";
import { useRememberedHeight } from "../../../hooks/useRememberedHeight.ts";
import { useFeature } from "../../../context/PreferencesContext.tsx";
import { lastUser } from "../../auth/api.ts";
import { localToday } from "../../body/api.ts";
import { createSwrCache } from "../../../utils/swrCache.ts";
import { useSwr } from "../../../utils/useSwr.ts";
import { getHealthDay, getReadiness, type GetReadinessOutput, type HealthData } from "../../health/api.ts";
import { unusualNightsText } from "../../health/unusualNightsText.ts";
import { useSickVersion } from "../../sick-days/api.ts";
import SickQuestion from "../../sick-days/SickQuestion.tsx";
import { metricPath } from "../../insights/metrics.ts";
import { HEADLINES, hasToday, readinessReasons, todayFacts } from "../today.ts";
import { lastDays } from "../useDashboardData.ts";
import type { UpNextData } from "../../templates/api.ts";
import {t, tn} from "../../../i18n/index.ts";

/** The notes that say nothing is going on: left out, so the ones that matter stand out. */
const QUIET = new Set(["normal", t("week normal"), t("last night"), t("so far"), t("not in yet")]);
/** The direction that's bad news for recovery, per number. */
const WORSE: Record<string, string> = { Sleep: "below", HRV: "below", "Resting heart rate": "above" };

interface TodayHealthData { day: HealthData | null; answer: GetReadinessOutput | null; before: HealthData | null }

/** The last answer per user: shown at once on a return visit, refreshed behind it, dropped by any write. */
const todayCache = createSwrCache<TodayHealthData>("dashboard-today-health");


/** Recovery against your own baseline, then last night and steps so far; the reasons are one tap away. */
function TodayHealth({ onReady }: { onReady: () => void }) {
    const today = localToday();
    const sickVersion = useSickVersion();
    // The server answers null for readiness when a setting hides it. One failing doesn't take the other along.
    const { data, failed } = useSwr<TodayHealthData>(todayCache, lastUser()?.id, async () => {
        const [day, answer, before] = await Promise.allSettled([getHealthDay(today), getReadiness(today), getHealthDay(lastDays(2, today)[0])]);
        if (day.status === "rejected" && answer.status === "rejected") throw new Error("health");
        return { day: day.status === "fulfilled" ? day.value : null, answer: answer.status === "fulfilled" ? answer.value : null, before: before.status === "fulfilled" ? before.value : null };
    }, [today, sickVersion]);

    const ready = !!data || failed;
    useEffect(() => { if (ready) onReady(); }, [ready, onReady]);

    if (!data && !failed) return <div className="today-health"><Skeleton height="6.5rem" radius="var(--radius-md)" /></div>;
    if (!data) return <EmptyState>{t("Couldn't load today's health data.")}</EmptyState>;

    const readiness = data.answer?.readiness ?? null;
    // An answer kept from before #324 has no unusualNights.
    const nights = data.answer?.unusualNights;
    const since = data.answer?.askAboutSickDays;
    const unusual = nights && (
        <>
            <p className="today-unusual">{unusualNightsText(nights)}</p>
            {since && <SickQuestion since={since} />}
        </>
    );
    const facts = todayFacts(data.day, readiness, data.before);
    const anything = hasToday(facts);
    if (!anything && !unusual && (!readiness || readiness.state === "NoData")) {
        return (
            <EmptyState>
                {t("No sleep, recovery or steps yet.")}{" "}<Link to="/profile/connections" className="widget-link">{t("Connect an app")}</Link>
            </EmptyState>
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
                {unusual}
                <p className="today-building">
                    <span className="today-building-when">{tn(left, "Readiness in {count} day", "Readiness in {count} days")}</span>
                    {known.map(f => (
                        <span key={f.label} className="today-building-fact">
                            {f.label === "Resting heart rate" ? t("Resting HR") : f.label} <b>{f.value}</b>
                        </span>
                    ))}
                </p>
            </div>
        );
    }

    // How far along a baseline is belongs behind the "?", not under every number.
    const building = new Set((readiness?.signals ?? []).map(s => t("baseline: day {days} of 14", { days: s.days })));
    const quiet = (note: string) => QUIET.has(note) || building.has(note);
    return (
        <div className="today-health">
            {unusual}
            {readiness && (
                <div className="today-readiness">
                    <p className={`today-state ${readiness.state.toLowerCase()}`}>
                        {HEADLINES[readiness.state]}
                    </p>
                    <InfoHint label={t("Why?")} size={16}>
                        <ul className="today-reasons">
                            {readiness.baseline === "Provisional" && <li>{t("Provisional: your baseline is still being built.")}</li>}
                            {readinessReasons(readiness).map(r => <li key={r}>{r}</li>)}
                        </ul>
                        <MethodLink to="readiness" />
                    </InfoHint>
                </div>
            )}
            <dl className="today-facts">
                {facts.map(f => {
                    const worse = WORSE[f.label] != null && f.note.endsWith(t("{value} normal", { value: WORSE[f.label] }));
                    return (
                        <div key={f.label} className={worse ? "flagged" : undefined}>
                            <dt>{f.label === "Resting heart rate" ? t("Resting HR") : f.label}</dt>
                            <dd className="today-value">
                                {f.label === "Sleep" && f.value != null
                                    ? <Link to={metricPath("sleep")} className="today-fact-link" aria-label={t("Sleep, {value}: open sleep insights", { value: f.value })}>{f.value}</Link>
                                    : (f.value ?? "—")}
                            </dd>
                            {!quiet(f.note) && <dd className="today-note">{f.note.replace(/^week /, "")}</dd>}
                        </div>
                    );
                })}
            </dl>
        </div>
    );
}

const UpNextBones = () => (
    <div className="up-next"><Skeleton height="5rem" radius="var(--radius-md)" /></div>
);

/** The morning card (#79): how recovered you look, last night, steps so far and the workout to start. */
function TodayWidget({ next, hasTemplates, loading }: { next: UpNextData | null; hasTemplates: boolean; loading?: boolean }) {
    const health = useFeature("healthData");
    const programs = useFeature("programs");
    const [healthReady, setHealthReady] = useState(false);
    const [programReady, setProgramReady] = useState(false);
    const onHealth = useCallback(() => setHealthReady(true), []);
    const onProgram = useCallback(() => setProgramReady(true), []);
    const settled = !loading && (healthReady || !health) && (programReady || !programs);
    const { ref, style } = useRememberedHeight<HTMLDivElement>("today", settled, 84);
    return (
        <Card className="today-widget" aria-busy={!settled || undefined}>
            <CardHeader title={t("Today")} />
            <div className="today" ref={ref} style={style}>
                {health && <TodayHealth onReady={onHealth} />}
                {loading ? <UpNextBones />
                    : <ProgramToday onReady={onProgram} placeholder={<UpNextBones />}><UpNext next={next} hasTemplates={hasTemplates} /></ProgramToday>}
            </div>
        </Card>
    );
}

export default TodayWidget;
