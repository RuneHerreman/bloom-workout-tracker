import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { Crosshair, List, Map as MapIcon, Maximize2, SlidersHorizontal, X } from "lucide-react";
import HeaderComponent from "../../components/general/HeaderComponent.tsx";
import ModuleOffPage from "../../components/general/ModuleOffPage.tsx";
import Overlay from "../../components/general/OverlayComponent.tsx";
import PageLoader from "../../components/general/PageLoader.tsx";
import InfoHint from "../../components/general/InfoHint.tsx";
import Button from "../../components/ui/Button.tsx";
import Chip from "../../components/ui/Chip.tsx";
import EmptyState from "../../components/ui/EmptyState.tsx";
import { useFeature } from "../../context/PreferencesContext.tsx";
import { useDarkModeContext } from "../../context/DarkModeContext.tsx";
import { getLogs, peekLogs } from "../logbook/api.ts";
import { below } from "../../utils/breakpoints.ts";
import { getRoutePolylines } from "./api.ts";
import RouteMap, { type FitRequest } from "./RouteMap.tsx";
import RouteFilterForm from "./RouteFilterForm.tsx";
import RouteActivityList from "./RouteActivityList.tsx";
import { legendGradient } from "./densityRamp.ts";
import {
    NO_FILTERS, activityMeta, applyFilters, filterOptions, isFiltered,
    type ActivityMetaById, type RouteFilters,
} from "./routeFilters.ts";
import {
    decodeRoutes, formatKm, mergeBounds, routeAreas, routesNear, uniqueTiles,
    type ExplorerRoute, type LatLon,
} from "./routeGeometry.ts";
import "./routes.css";

const PHONE = below("md");
const subscribe = (cb: () => void) => {
    const mq = matchMedia(PHONE);
    mq.addEventListener("change", cb);
    return () => mq.removeEventListener("change", cb);
};
const usePhone = () => useSyncExternalStore(subscribe, () => matchMedia(PHONE).matches, () => false);

/** Filters survive a trip to an activity and back. */
let remembered: RouteFilters = NO_FILTERS;

const EMPTY_META: ActivityMetaById = new Map();
// Everything since before any GPS watch: one request, filtered in the browser from there.
const FROM = "2000-01-01";
const today = () => new Date().toLocaleDateString("sv-SE");

interface Pick { at: LatLon; toleranceM: number }

function RouteExplorer() {
    const { dark } = useDarkModeContext();
    const phone = usePhone();
    const [all, setAll] = useState<ExplorerRoute[] | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [meta, setMeta] = useState<ActivityMetaById>(() => { const l = peekLogs(); return l ? activityMeta(l) : EMPTY_META; });
    const [filters, setFilters] = useState<RouteFilters>(remembered);
    const [pick, setPick] = useState<Pick | null>(null);
    const [selectedId, setSelectedId] = useState<string | null>(null);
    const [fit, setFit] = useState<FitRequest>({ bounds: null, seq: 0 });
    const [sheet, setSheet] = useState(false);
    const [drawer, setDrawer] = useState(false);
    const [renderMs, setRenderMs] = useState<number | null>(null);

    useEffect(() => {
        let alive = true;
        getRoutePolylines(FROM, today())
            .then(data => {
                if (!alive) return;
                const routes = decodeRoutes(data);
                setAll(routes);
                // Frame what the remembered filters leave, once the data is here.
                setFit(f => ({ bounds: mergeBounds(applyFilters(routes, remembered, EMPTY_META).map(r => r.bounds)), seq: f.seq + 1 }));
            })
            .catch(e => { if (alive) setError((e as { error?: string }).error ?? "Couldn't load your routes."); });
        // Gear and durations come from the logbook; the map works without them.
        getLogs().then(logs => { if (alive) setMeta(activityMeta(logs)); }).catch(() => {});
        return () => { alive = false; };
    }, []);

    const filtered = useMemo(() => (all ? applyFilters(all, filters, meta) : []), [all, filters, meta]);
    const options = useMemo(() => filterOptions(all ?? [], meta), [all, meta]);
    const stats = useMemo(() => ({
        km: filtered.reduce((n, r) => n + r.distanceKm, 0),
        tiles: uniqueTiles(filtered),
    }), [filtered]);
    const areas = useMemo(() => routeAreas(filtered), [filtered]);
    const hits = useMemo(() => (pick ? routesNear(filtered, pick.at, pick.toleranceM) : []), [filtered, pick]);
    const activeId = selectedId && filtered.some(r => r.id === selectedId) ? selectedId : null;

    const fitTo = useCallback((routes: readonly ExplorerRoute[]) => {
        setFit(f => ({ bounds: mergeBounds(routes.map(r => r.bounds)), seq: f.seq + 1 }));
    }, []);

    function changeFilters(next: RouteFilters) {
        remembered = next;
        setFilters(next);
        setSelectedId(null);
        if (all) fitTo(applyFilters(all, next, meta));
    }

    function onPick(at: LatLon, toleranceM: number) {
        setPick({ at, toleranceM });
        setSelectedId(null);
        setDrawer(true);
    }

    function clearPick() { setPick(null); setSelectedId(null); setDrawer(false); }

    if (error) return <div className="rx-state" role="alert">{error}</div>;
    if (!all) return <PageLoader />;
    if (!all.length) {
        return (
            <div className="rx-state">
                <EmptyState variant="block" icon={<MapIcon aria-hidden />} action={<Button to="/logbook">Open logbook</Button>}>
                    No routes yet. Activities with a GPS track show up here: sync Strava or attach a GPX file.
                </EmptyState>
            </div>
        );
    }

    const listLabel = pick ? `Activities at this spot` : "All activities";
    const listRoutes = pick ? hits : filtered;
    const list = (
        <section className="rx-results" aria-labelledby="rx-results-title">
            <header className="rx-results-head">
                <h2 id="rx-results-title">{listLabel} <span className="rx-count">{listRoutes.length}</span></h2>
                {pick && <Button variant="link" size="sm" onClick={clearPick}>Show all</Button>}
            </header>
            {pick && !hits.length
                ? <p className="rx-muted">No activity passes here. Click closer to a line.</p>
                : <RouteActivityList routes={listRoutes} meta={meta} selectedId={activeId} onSelect={setSelectedId} label={listLabel} />}
        </section>
    );

    const jumps = (
        <div className="rx-jumps">
            <Chip icon={<Maximize2 size={14} aria-hidden />} onClick={() => { fitTo(filtered); setSheet(false); }}>Fit to data</Chip>
            {areas.length > 1 && areas.map(a => (
                <Chip key={a.id} icon={<Crosshair size={14} aria-hidden />}
                    onClick={() => { setFit(f => ({ bounds: a.bounds, seq: f.seq + 1 })); setSheet(false); }}>
                    Area {a.id} <span className="rx-chip-count">{a.count}</span>
                </Chip>
            ))}
        </div>
    );

    const statsBar = (
        <dl className="rx-stats" aria-label="Totals for the current filters">
            <div><dt>Activities</dt><dd>{filtered.length.toLocaleString("en-GB")}</dd></div>
            <div><dt>Distance</dt><dd>{formatKm(stats.km)}</dd></div>
            <div><dt>Tiles</dt><dd>{stats.tiles.toLocaleString("en-GB")}</dd></div>
        </dl>
    );

    const filterForm = <RouteFilterForm filters={filters} options={options} onChange={changeFilters} />;

    return (
        <div className="rx-body" data-routes={filtered.length} data-render-ms={renderMs === null ? undefined : Math.round(renderMs)}>
            <div className="rx-map-wrap" role="region" aria-label="Route map">
                <RouteMap
                    routes={filtered}
                    selectedId={activeId}
                    dark={dark}
                    fit={fit}
                    marker={pick?.at ?? null}
                    onPick={onPick}
                    onDrawn={setRenderMs}
                />

                {phone && (
                    <div className="rx-topbar">
                        {statsBar}
                        <span className="rx-tool-wrap">
                            <Button variant="soft" iconOnly label="Filters and areas" icon={<SlidersHorizontal aria-hidden />} onClick={() => setSheet(true)} />
                            {isFiltered(filters) && <span className="rx-dot" aria-label="Filters on" />}
                        </span>
                        <Button variant="soft" iconOnly label="List of activities" icon={<List aria-hidden />}
                            aria-expanded={drawer} onClick={() => setDrawer(d => !d)} />
                    </div>
                )}

                {!(phone && drawer) && (
                    <div className="rx-legend" aria-label="Legend">
                        <span>One pass</span>
                        <span className="rx-legend-bar" style={{ background: legendGradient(dark) }} aria-hidden />
                        <span>Many</span>
                    </div>
                )}

                {phone && drawer && (
                    <div className="rx-drawer">
                        <span className="rx-drawer-close">
                            <Button variant="ghost" size="sm" iconOnly label="Close list" icon={<X aria-hidden />} onClick={() => setDrawer(false)} />
                        </span>
                        {list}
                        {/* The drawer covers the map's own credit, so it carries it (OpenStreetMap's licence). */}
                        <p className="rx-credit">© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors</p>
                    </div>
                )}
            </div>

            {!phone && (
                <aside className="rx-panel" aria-label="Explorer panel">
                    <div className="rx-panel-head">
                        {statsBar}
                        <InfoHint title="Route explorer">
                            Click the map where lines overlap to list the activities that passed there. Tiles are map squares of about 1.5 km.
                        </InfoHint>
                    </div>
                    {jumps}
                    {/* A fresh pick goes first: it is what the click was for. */}
                    {pick && list}
                    <h2 className="rx-panel-title">Filters</h2>
                    {filterForm}
                    {!pick && list}
                </aside>
            )}

            {phone && sheet && (
                <Overlay title="Filters" subtitle={`${filtered.length} of ${all.length} activities`} onClose={() => setSheet(false)}>
                    <div className="rx-sheet">
                        {jumps}
                        <RouteFilterForm filters={filters} options={options} onChange={changeFilters} action={
                            <Button variant="primary" onClick={() => setSheet(false)}>
                                Show {filtered.length} {filtered.length === 1 ? "activity" : "activities"}
                            </Button>
                        } />
                    </div>
                </Overlay>
            )}
        </div>
    );
}

export default function RouteExplorerPage() {
    const cardioOn = useFeature("cardio");
    // Off = hidden and no fetching: the explorer component (which loads the data) never mounts.
    if (!cardioOn) return <ModuleOffPage title="Route explorer" />;
    return (
        <div className="route-explorer">
            <HeaderComponent
                title="Route explorer"
                subtitle="Everywhere you've been, brightest where you go most."
                back={{ to: "/insights", label: "Insights" }}
            />
            <RouteExplorer />
        </div>
    );
}
