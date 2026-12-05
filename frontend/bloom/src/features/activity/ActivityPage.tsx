import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useParams } from "react-router-dom";
import { ChevronLeft, MapPinOff } from "lucide-react";
import HeaderComponent from "../../components/general/HeaderComponent.tsx";
import ModuleOffPage from "../../components/general/ModuleOffPage.tsx";
import Skeleton from "../../components/general/Skeleton.tsx";
import { useFeature } from "../../context/PreferencesContext.tsx";
import { getRouteStreams, isNotFound } from "./api.ts";
import { hasValues, type Streams } from "./activityData.ts";
import ActivitySummary from "./components/ActivitySummary.tsx";
import ActivityMap from "./components/ActivityMap.tsx";
import ActivityCharts from "./components/ActivityCharts.tsx";
import SplitsTable from "./components/SplitsTable.tsx";
import SelectionStats from "./components/SelectionStats.tsx";
import type { Range } from "./rangeStats.ts";
import ActivityZones from "./components/ActivityZones.tsx";
import ActivityBestEfforts from "./components/ActivityBestEfforts.tsx";
import ActivityPrs from "./components/ActivityPrs.tsx";
import { useRouteBestEfforts } from "./useRouteBestEfforts.ts";
import "../../assets/css/activity.css";

/** A titled block of the page. Later sections (best efforts #52) are added as more of these. */
function ActivitySection({ id, title, children }: { id: string; title: string; children: ReactNode }) {
    return (
        <section className="activity-section" aria-labelledby={`activity-${id}`}>
            <h2 className="activity-section-title" id={`activity-${id}`}>{title}</h2>
            {children}
        </section>
    );
}

const sportLabel = (sport: string) => (sport ? sport.charAt(0).toUpperCase() + sport.slice(1).toLowerCase() : "Activity");

function ActivityContent({ id }: { id: string }) {
    // The result remembers which workout it belongs to, so another id shows the skeleton at once.
    const [result, setResult] = useState<{ id: string; streams?: Streams; missing?: boolean; error?: string } | null>(null);
    /** The one cursor everything follows: an index into the streams (same index = same moment). */
    const [cursor, setCursor] = useState<number | null>(null);
    /** The selected stretch (#50), shared by the charts, the map, the splits and the stats card. */
    const [selection, setSelection] = useState<Range | null>(null);
    const efforts = useRouteBestEfforts(id);
    const statsRef = useRef<HTMLDivElement>(null);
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
        getRouteStreams(id).then(
            streams => { if (alive) setResult({ id, streams }); },
            e => { if (alive) setResult({ id, missing: isNotFound(e), error: e?.error ?? "Couldn't load this activity." }); },
        );
        return () => { alive = false; };
    }, [id]);

    const settled = result?.id === id ? result : null;
    const streams = settled?.streams;
    const subtitle = streams
        ? new Date(streams.startedAt).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" })
        : undefined;

    return (
        <div className="activity-page">
            <HeaderComponent
                title={streams ? sportLabel(streams.sport) : "Activity"}
                subtitle={subtitle}
                action={<Link to="/logbook" className="activity-back"><ChevronLeft size={16} aria-hidden /> Logbook</Link>}
            />
            <div className="activity-body">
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
                        <p>{settled.missing ? "This workout has no route to analyse." : settled.error}</p>
                        <Link to="/logbook">Back to the logbook</Link>
                    </div>
                )}
                {streams && (
                    <>
                        <ActivityPrs efforts={efforts} />
                        <ActivitySummary streams={streams} />
                        <ActivitySection id="map" title="Route">
                            <ActivityMap streams={streams} cursor={cursor} onCursor={setCursor} selection={selection} />
                        </ActivitySection>
                        <ActivitySection id="charts" title="Analysis">
                            <ActivityCharts streams={streams} cursor={cursor} onCursor={setCursor} selection={selection} onSelect={setSelection} />
                            <div ref={statsRef} className="activity-selection-slot">
                                {selection && <SelectionStats streams={streams} range={selection} onClear={clearSelection} />}
                            </div>
                        </ActivitySection>
                        {hasValues(streams.hr) && (
                            <ActivitySection id="zones" title="Heart-rate zones">
                                <ActivityZones streams={streams} />
                            </ActivitySection>
                        )}
                        <SplitsSection streams={streams} onCursor={setCursor} selection={selection} onSelect={selectSplit} />
                        {efforts && efforts.length > 0 && (
                            <ActivitySection id="best-efforts" title="Best efforts">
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
    if (!streams.timeS) return null;
    return (
        <ActivitySection id="splits" title="Splits">
            <SplitsTable streams={streams} onCursor={onCursor} selection={selection} onSelect={onSelect} />
        </ActivitySection>
    );
}

function ActivityPage() {
    const { id } = useParams();
    const enabled = useFeature("cardio");
    if (!enabled) return <ModuleOffPage title="Cardio & routes" />;
    // Keyed by id: opening another activity starts with a clean cursor.
    return <ActivityContent key={id} id={id ?? ""} />;
}

export default ActivityPage;
