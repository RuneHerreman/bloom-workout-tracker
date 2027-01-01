import { useSearchParams } from "react-router-dom";
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { Crosshair, Funnel, List, Maximize2, X } from "../../components/icons/index.tsx";
import HeaderComponent from "../../components/general/HeaderComponent.tsx";
import ModuleOffPage from "../../components/general/ModuleOffPage.tsx";
import Overlay from "../../components/general/OverlayComponent.tsx";
import PageLoader from "../../components/general/PageLoader.tsx";
import InfoHint from "../../components/general/InfoHint.tsx";
import Button from "../../components/ui/Button.tsx";
import Chip from "../../components/ui/Chip.tsx";
import EmptyState from "../../components/ui/EmptyState.tsx";
import { useFeature, usePreferences } from "../../context/PreferencesContext.tsx";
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
import {t, tn} from "../../i18n/index.ts";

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
const today = () => new Date().toLocaleDateString("sv-SE");

interface Pick { at: LatLon; toleranceM: number }

function RouteExplorer() {
    const { dark } = useDarkModeContext();
    const phone = usePhone();
    const [all, setAll] = useState<ExplorerRoute[] | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [meta, setMeta] = useState<ActivityMetaById>(() => { const l = peekLogs(); return l ? activityMeta(l) : EMPTY_META; });
    // A link from a gear item's page asks for its routes only.
    const [params, setParams] = useSearchParams();
    const asked = params.get("gear");
    const [filters, setFilters] = useState<RouteFilters>(() => (remembered = asked ? { ...NO_FILTERS, gear: asked } : remembered));
    // Used once: after that the filters are yours to change.
    useEffect(() => { if (asked) setParams({}, { replace: true }); }, [asked, setParams]);
    const [pick, setPick] = useState<Pick | null>(null);
    const [selectedId, setSelectedId] = useState<string | null>(null);
    const [fit, setFit] = useState<FitRequest>({ bounds: null, seq: 0 });
    const [sheet, setSheet] = useState(false);
    const [drawer, setDrawer] = useState(false);
    const [renderMs, setRenderMs] = useState<number | null>(null);

    useEffect(() => {
        let alive = true;
        // All of your history in one request (no start date); the period filter works in the browser from there.
        // Gear and durations come from the logbook; the map works without them.
        const known = getLogs().then(activityMeta, () => EMPTY_META);
        known.then(m => { if (alive) setMeta(m); });
        getRoutePolylines(null, today())
            .then(async data => {
                // Only a gear filter needs the logbook to know what's left.
                const meta = remembered.gear ? await known : EMPTY_META;
                if (!alive) return;
                const routes = decodeRoutes(data);
                setAll(routes);
                // Frame what the remembered filters leave, once the data is here.
                setFit(f => ({ bounds: mergeBounds(applyFilters(routes, remembered, meta).map(r => r.bounds)), seq: f.seq + 1 }));
            })
            .catch(e => { if (alive) setError((e as { error?: string }).error ?? t("Couldn't load your routes.")); });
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
                <EmptyState ghost="rows" rows={4} action={<Button variant="soft" to="/logbook">{t("Open logbook")}</Button>}>
                    {t("No routes yet")}
                </EmptyState>
            </div>
        );
    }

    const listLabel = pick ? t("Activities at this spot") : t("All activities");
    const listRoutes = pick ? hits : filtered;
    const list = (
        <section className="rx-results" aria-labelledby="rx-results-title">
            <header className="rx-results-head">
                <h2 id="rx-results-title">{listLabel} <span className="rx-count">{listRoutes.length}</span></h2>
                {pick && <Button variant="link" size="sm" onClick={clearPick}>{t("Show all")}</Button>}
            </header>
            {pick && !hits.length
                ? <p className="rx-muted">{t("No activity passes here. Click closer to a line.")}</p>
                : <RouteActivityList routes={listRoutes} meta={meta} selectedId={activeId} onSelect={setSelectedId} label={listLabel} />}
        </section>
    );

    const jumps = (
        <div className="rx-jumps">
            <Chip icon={<Maximize2 size={14} aria-hidden />} onClick={() => { fitTo(filtered); setSheet(false); }}>{t("Fit to data")}</Chip>
            {areas.length > 1 && areas.map(a => (
                <Chip key={a.id} icon={<Crosshair size={14} aria-hidden />}
                    onClick={() => { setFit(f => ({ bounds: a.bounds, seq: f.seq + 1 })); setSheet(false); }}>
                    {t("Area {id}", { id: a.id })}{" "}<span className="rx-chip-count">{a.count}</span>
                </Chip>
            ))}
        </div>
    );

    const statsBar = (
        <dl className="rx-stats" aria-label={t("Totals for the current filters")}>
            <div><dt>{t("Activities")}</dt><dd>{filtered.length.toLocaleString("en-GB")}</dd></div>
            <div><dt>{t("Distance")}</dt><dd>{formatKm(stats.km)}</dd></div>
            <div><dt>{t("Tiles")}</dt><dd>{stats.tiles.toLocaleString("en-GB")}</dd></div>
        </dl>
    );

    const filterForm = <RouteFilterForm filters={filters} options={options} onChange={changeFilters} />;

    return (
        <div className="rx-body" data-routes={filtered.length} data-render-ms={renderMs === null ? undefined : Math.round(renderMs)}>
            <div className="rx-map-wrap" role="region" aria-label={t("Route map")}>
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
                            <Button variant="soft" iconOnly label={t("Filters and areas")} icon={<Funnel aria-hidden />} onClick={() => setSheet(true)} />
                            {isFiltered(filters) && <span className="rx-dot" aria-label={t("Filters on")} />}
                        </span>
                        <Button variant="soft" iconOnly label={t("List of activities")} icon={<List aria-hidden />}
                            aria-expanded={drawer} onClick={() => setDrawer(d => !d)} />
                    </div>
                )}

                {!(phone && drawer) && (
                    <div className="rx-legend" aria-label={t("Legend")}>
                        <span>{t("One pass")}</span>
                        <span className="rx-legend-bar" style={{ background: legendGradient(dark) }} aria-hidden />
                        <span>{t("Many")}</span>
                    </div>
                )}

                {phone && drawer && (
                    <div className="rx-drawer">
                        <span className="rx-drawer-close">
                            <Button variant="ghost" size="sm" iconOnly label={t("Close list")} icon={<X aria-hidden />} onClick={() => setDrawer(false)} />
                        </span>
                        {list}
                        {/* The drawer covers the map's own credit, so it carries it (OpenStreetMap's licence). */}
                        <p className="rx-credit">© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">{t("OpenStreetMap")}</a>{" "}{t("contributors")}</p>
                    </div>
                )}
            </div>

            {!phone && (
                <aside className="rx-panel" aria-label={t("Explorer panel")}>
                    <div className="rx-panel-head">
                        {statsBar}
                        <InfoHint title={t("Route explorer")}>
                            {t("Click the map where lines overlap to list the activities that passed there. Tiles are map squares of about 1.5 km.")}
                        </InfoHint>
                    </div>
                    {jumps}
                    {/* A fresh pick goes first: it is what the click was for. */}
                    {pick && list}
                    <h2 className="ui-card-title">{t("Filters")}</h2>
                    {filterForm}
                    {!pick && list}
                </aside>
            )}

            {phone && sheet && (
                <Overlay title={t("Filters")} subtitle={t("{count}/{total} activities", { count: filtered.length, total: all.length })} onClose={() => setSheet(false)}>
                    <div className="rx-sheet">
                        {jumps}
                        <RouteFilterForm filters={filters} options={options} onChange={changeFilters} action={
                            <Button variant="primary" onClick={() => setSheet(false)}>
                                {tn(filtered.length, "Show {count} activity", "Show {count} activities")}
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
    const { settled } = usePreferences();
    // Off = hidden and no fetching: the explorer component (which loads the data) never mounts.
    if (!cardioOn) return <ModuleOffPage setting="cardio" title={t("Route explorer")} />;
    return (
        <div className="route-explorer">
            <HeaderComponent
                title={t("Route explorer")}
                back={{ to: "/insights", label: t("Insights") }}
            />
            {/* A new device starts on the defaults, so wait for the user's own settings before fetching anything. */}
            {settled ? <RouteExplorer /> : <PageLoader />}
        </div>
    );
}
