import { useCallback, useEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { GitCompareArrows, MapPinOff } from "../../components/icons/index.tsx";
import PageHeader from "../../components/ui/PageHeader.tsx";
import { useLoad } from "../insights/metric/useLoad.ts";
import { getLogsOfEveryKind, peekLogsOfEveryKind } from "../logbook/api.ts";
import ModuleOffPage from "../../components/general/ModuleOffPage.tsx";
import Skeleton from "../../components/general/Skeleton.tsx";
import { useFeature } from "../../context/PreferencesContext.tsx";
import { exerciseQuery, getRouteStreams, isNotFound, routeError } from "./api.ts";
import Button from "../../components/ui/Button.tsx";
import { t } from "../../i18n/index.ts";
import { hasDistance, hasGps, hasValues, type Streams } from "./activityData.ts";
import ActivitySummary from "./components/ActivitySummary.tsx";
import ActivityMap from "./components/ActivityMap.tsx";
import ActivityCharts from "./components/ActivityCharts.tsx";
import SplitsTable from "./components/SplitsTable.tsx";
import SelectionStats from "./components/SelectionStats.tsx";
import type { Range } from "./rangeStats.ts";
import ActivityZones from "./components/ActivityZones.tsx";
import ActivityHrSource from "./components/ActivityHrSource.tsx";
import ActivityBestEfforts from "./components/ActivityBestEfforts.tsx";
import ActivityPrs from "./components/ActivityPrs.tsx";
import { useRouteBestEfforts } from "./useRouteBestEfforts.ts";
import "./activity.css";
import { locale } from "../../i18n/index.ts";

/** A titled block of the page. Later sections (best efforts #52) are added as more of these. */
function ActivitySection({ id, title, children }: { id: string; title: string; children: ReactNode }) {
    return (
        <section className="activity-section" aria-labelledby={`activity-${id}`}>
            <h2 className="ui-section-title" id={`activity-${id}`}>{title}</h2>
            {children}
        </section>
    );
}

const sportLabel = (sport: string) => (sport ? sport.charAt(0).toUpperCase() + sport.slice(1).toLowerCase() : t("Activity"));

function ActivityContent({ id, exercise }: { id: string; exercise?: number }) {
    // The result remembers which workout it belongs to, so another id shows the skeleton at once.
    const [result, setResult] = useState<{ id: string; streams?: Streams; missing?: boolean; error?: string } | null>(null);
    /** The one cursor everything follows: an index into the streams (same index = same moment). */
    const [cursor, setCursor] = useState<number | null>(null);
    /** The selected stretch (#50), shared by the charts, the map, the splits and the stats card. */
    const [selection, setSelection] = useState<Range | null>(null);
    const efforts = useRouteBestEfforts(id, exercise);
    const statsRef = useRef<HTMLDivElement>(null);
    // Back to where you came from (the log, the routes list); opened by address, the link goes to its log.
    const navigate = useNavigate();
    const goBack = (e: MouseEvent<HTMLAnchorElement>) => {
        if ((window.history.state?.idx ?? 0) > 0) { e.preventDefault(); navigate(-1); }
    };
    const clearSelection = useCallback(() => setSelection(null), []);
    // A split selected from the table: bring the stats into view if they're off screen.
    const selectSplit = useCallback((range: Range | null) => {
        setSelection(range);
        if (range) requestAnimationFrame(() => statsRef.current?.scrollIntoView({ block: "nearest" }));
    }, []);
    useEffect(() => {
        if (!selection) return;
        const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setSelection(null); };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [selection]);

    useEffect(() => {
        let alive = true;
        getRouteStreams(id, exercise).then(
            streams => { if (alive) setResult({ id, streams }); },
            e => { if (alive) setResult({ id, missing: isNotFound(e), error: routeError(e) }); },
        );
        return () => { alive = false; };
    }, [id, exercise]);

    const settled = result?.id === id ? result : null;
    const streams = settled?.streams;
    // The workout's own name leads ("Morning run"); the sport and when go under it.
    const logs = useLoad("logs-every-kind", getLogsOfEveryKind, peekLogsOfEveryKind);
    const name = logs.data?.find(l => l.id === id)?.name?.trim();
    const when = streams
        ? new Date(streams.startedAt).toLocaleString(locale(), { weekday: "short", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })
        : undefined;
    const subtitle = streams ? [name ? sportLabel(streams.sport) : null, when].filter(Boolean).join(" · ") : undefined;

    return (
        <div className="activity-page">
            <PageHeader
                title={name || (streams ? sportLabel(streams.sport) : t("Activity"))}
                subtitle={subtitle}
                back={{ to: `/logbook/${id}`, label: t("Logbook"), onClick: goBack }}
                actions={streams && hasGps(streams) && <Button variant="soft" icon={<GitCompareArrows size={14} />} to={`/activities/${id}/compare${exerciseQuery(exercise)}`}>{t("Compare")}</Button>}
            />
            <div className="page-body sections activity-body">
                {!settled && (
                    <div aria-busy="true" className="activity-loading">
                        <Skeleton height="4rem" />
                        <Skeleton height="20rem" />
                        <Skeleton height="12rem" />
                    </div>
                )}
                {settled && !streams && (
                    <div className="activity-empty" role={settled.missing ? undefined : "alert"}>
                        <MapPinOff size={28} aria-hidden />
                        <p>{settled.missing ? t("This workout has no route to analyse.") : settled.error}</p>
                        <Link to="/logbook">{t("Back to the logbook")}</Link>
                    </div>
                )}
                {streams && (
                    <>
                        <ActivityPrs efforts={efforts} />
                        <ActivitySummary streams={streams} />
                        {hasGps(streams) && (
                            <ActivitySection id="map" title={t("Route")}>
                                <ActivityMap streams={streams} cursor={cursor} onCursor={setCursor} selection={selection} />
                            </ActivitySection>
                        )}
                        <ActivitySection id="charts" title={t("Analysis")}>
                            <ActivityHrSource streams={streams} onChange={next => setResult({ id, streams: next })} />
                            <ActivityCharts streams={streams} cursor={cursor} onCursor={setCursor} selection={selection} onSelect={setSelection} />
                            <div ref={statsRef} className="activity-selection-slot">
                                {selection && <SelectionStats streams={streams} range={selection} onClear={clearSelection} />}
                            </div>
                        </ActivitySection>
                        {hasValues(streams.hr) && (
                            <ActivitySection id="zones" title={t("Heart-rate zones")}>
                                <ActivityZones streams={streams} />
                            </ActivitySection>
                        )}
                        <SplitsSection streams={streams} onCursor={setCursor} selection={selection} onSelect={selectSplit} />
                        {efforts && efforts.length > 0 && (
                            <ActivitySection id="best-efforts" title={t("Best efforts")}>
                                <ActivityBestEfforts efforts={efforts} selected={selection} onSelect={selectSplit} />
                            </ActivitySection>
                        )}
                    </>
                )}
            </div>
        </div>
    );
}

function SplitsSection({ streams, onCursor, selection, onSelect }: {
    streams: Streams; onCursor: (i: number | null) => void; selection: Range | null; onSelect: (r: Range | null) => void;
}) {
    // SplitsTable renders nothing without a clock; keep the heading out too.
    if (!streams.timeS || !hasDistance(streams)) return null;
    return (
        <ActivitySection id="splits" title={t("Splits")}>
            <SplitsTable streams={streams} onCursor={onCursor} selection={selection} onSelect={onSelect} />
        </ActivitySection>
    );
}

function ActivityPage() {
    const { id } = useParams();
    // Each exercise with a file has its own analysis: `?exercise=N` picks it (left out: the workout's first).
    const [params] = useSearchParams();
    const raw = params.get("exercise");
    const exercise = raw !== null && /^\d+$/.test(raw) ? Number(raw) : undefined;
    const enabled = useFeature("cardio");
    if (!enabled) return <ModuleOffPage setting="cardio" title={t("Cardio & routes")} />;
    // Keyed by route: opening another activity starts with a clean cursor.
    return <ActivityContent key={`${id}:${exercise ?? ""}`} id={id ?? ""} exercise={exercise} />;
}

export default ActivityPage;
