import EmptyState from "../../../components/ui/EmptyState.tsx";
import LoadFailed from "../../../components/ui/LoadFailed.tsx";
import { Fragment, useState, useEffect, useLayoutEffect, useRef, useMemo, useCallback, useDeferredValue, memo, type PointerEvent as ReactPointerEvent } from "react";
import { SearchField } from "../../../components/ui/Toolbar.tsx";
import FiltersMenu, { type FilterGroup } from "../../../components/ui/FiltersMenu.tsx";
import Button from "../../../components/ui/Button.tsx";
import Checkbox from "../../../components/ui/Checkbox.tsx";
import { Check, Dumbbell, Plus, Trash2, Walk } from "../../../components/icons/index.tsx";
import { isWorkout, logHasRoute, type LoggedWorkout, type WorkoutKind } from "../api.ts";
import { type LogFilterType, dominantTypeFromLog, matchesLogFilter, collapseEveryday, groupByMonth, type LogRow } from "../logbookUtils.ts";
import { mainCardio } from "../../../utils/workoutUtils.ts";
import type { Exercise } from "../../exercises/api.ts";
import LogSidebarCard, { EverydayRunCard } from "./LogSidebarCard.tsx";
import type { SyncState } from "./SyncBadge.tsx";
import SidebarSkeleton from "../../../components/general/SidebarSkeleton.tsx";
import { useBelow } from "../../../hooks/useBelow.ts";
import { usePreferences } from "../../../context/PreferencesContext.tsx";
import {t} from "../../../i18n/index.ts";

const FILTERS: LogFilterType[] = ["Strength", "Cardio", "Plyometric"];

/** "Where it came from" filter: logged in Bloom, or brought in by an activity source. */
const BLOOM = "bloom";
const SOURCE_NAMES: Record<string, string> = { "google-health": "Google Health", strava: "Strava", "intervals-icu": "intervals.icu" };
const sourceOf = (l: LoggedWorkout) => l.source ?? BLOOM;
const sourceName = (s: string) => (s === BLOOM ? t("Logged in Bloom") : SOURCE_NAMES[s] ?? s);

const EVERYDAY = "everyday";

/** Cards rendered per page; the next page is added when the end of the list comes into view. */
const PAGE = 60;

interface LogSideBarProps {
    /** Everyday activity too: hidden until its filter is on. */
    logs: LoggedWorkout[];
    /** By id: tells a run from a ride for the icons. */
    exercises: Record<string, Exercise>;
    draft?: LoggedWorkout | null;
    selectedId: string | null;
    /** Sessions logged on this device that aren't confirmed by the server yet, by log id. */
    syncStates?: ReadonlyMap<string, SyncState>;
    loading: boolean;
    /** The workouts didn't load: said so, never shown as an empty logbook. */
    failed?: boolean;
    onRetry: () => void;
    onSelect: (id: string) => void;
    /** Logs the first workout, from the empty list on a phone. */
    onStart: () => void;
    /** The pointer rests on a card, or a finger lands on it: it is probably opened next. */
    onPreload?: (id: string) => void;
    /** Selection mode, for deleting many logs at once (e.g. what a source logged by mistake). */
    selecting?: boolean;
    onStopSelecting?: () => void;
    onDeleteMany?: (ids: string[]) => Promise<void>;
    /** Makes the selected logs everyday activity, or workouts again. Absent when that module is off. */
    onKindMany?: (ids: string[], kind: WorkoutKind) => Promise<void>;
}

/**
 * Memoised, with pages of cards: with a few hundred logs, rendering every card
 * on each keystroke, filter click or logbook update made the page stutter.
 */
function LogSideBar({ logs: everyLog, exercises, draft, selectedId, syncStates, loading, failed, onRetry, onSelect, onStart, onPreload, selecting = false, onStopSelecting, onDeleteMany, onKindMany }: LogSideBarProps) {
    // The filter as you left it on this visit, else how the logbook opens (a setting).
    const { preferences } = usePreferences();
    const [everydayFilter, setEverydayFilter] = useState<boolean | null>(null);
    const showEveryday = everydayFilter ?? preferences.loggingAids.everydayInLogbook;
    const everydayCount = useMemo(() => everyLog.filter(l => !isWorkout(l)).length, [everyLog]);
    const logs = useMemo(() => (showEveryday ? everyLog : everyLog.filter(isWorkout)), [everyLog, showEveryday]);
    const [activeFilters, setActiveFilters] = useState<Set<LogFilterType>>(new Set());
    const [sources, setSources] = useState<string[]>([]);
    const [routes, setRoutes] = useState<("with" | "without")[]>([]);
    const [checked, setChecked] = useState<ReadonlySet<string>>(new Set());
    const [confirming, setConfirming] = useState(false);
    const [deleting, setDeleting] = useState(false);
    const [changing, setChanging] = useState(false);
    // Leaving selection mode forgets what was ticked.
    useEffect(() => { if (!selecting) { setChecked(new Set()); setConfirming(false); } }, [selecting]);
    const phone = useBelow("md");
    const [query, setQuery] = useState("");
    const listRef = useRef<HTMLDivElement>(null);
    const sentinelRef = useRef<HTMLDivElement>(null);

    // The page passes a new handler every render; keep one identity for the memoised cards.
    const latestSelect = useRef(onSelect);
    const selectingRef = useRef(selecting);
    useLayoutEffect(() => { latestSelect.current = onSelect; selectingRef.current = selecting; });
    // Passing over the list on the way elsewhere asks for nothing; resting on a card does.
    const hintTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
    useEffect(() => () => clearTimeout(hintTimer.current), []);
    function hint(e: ReactPointerEvent, delay: number) {
        clearTimeout(hintTimer.current);
        const id = (e.target as Element).closest<HTMLElement>("[data-id]")?.dataset.id;
        if (id && !selecting && (delay === 0 || e.pointerType === "mouse")) hintTimer.current = setTimeout(() => onPreload?.(id), delay);
    }
    const select = useCallback((id: string) => {
        if (!selectingRef.current) { latestSelect.current(id); return; }
        setConfirming(false);
        setChecked(prev => { const next = new Set(prev); if (!next.delete(id)) next.add(id); return next; });
    }, []);

    const sourceOptions = useMemo(() => {
        const counts = new Map<string, number>();
        logs.forEach(l => counts.set(sourceOf(l), (counts.get(sourceOf(l)) ?? 0) + 1));
        return [...counts].map(([value, count]) => ({ value, label: sourceName(value), count }));
    }, [logs]);
    // A source whose last log was deleted drops out of the filter, so the list never stays empty behind a hidden filter.
    const activeSources = useMemo(() => (sourceOptions.length > 1 ? sources.filter(s => sourceOptions.some(o => o.value === s)) : []), [sources, sourceOptions]);
    const counts = useMemo(() => ({ type: FILTERS.map(f => logs.filter(l => matchesLogFilter(l, f)).length), route: logs.filter(logHasRoute).length }), [logs]);

    const filters: FilterGroup[] = [
        { label: t("Type"), options: FILTERS.map((f, i) => ({ value: f, label: t(f), count: counts.type[i] })), selected: [...activeFilters], onChange: v => setActiveFilters(new Set(v as LogFilterType[])) },
        { label: t("Route"), options: [{ value: "with", label: t("With a route"), count: counts.route }, { value: "without", label: t("Without a route"), count: logs.length - counts.route }], selected: routes, onChange: v => setRoutes(v as typeof routes) },
    ];
    if (sourceOptions.length > 1) filters.push({ label: t("Source"), options: sourceOptions, selected: activeSources, onChange: setSources });
    if (everydayCount > 0) filters.push({
        label: t("Show"), options: [{ value: EVERYDAY, label: t("Everyday activity"), count: everydayCount }], selected: showEveryday ? [EVERYDAY] : [],
        base: preferences.loggingAids.everydayInLogbook ? [EVERYDAY] : [], onChange: v => setEverydayFilter(v.length > 0),
    });

    // The input updates straight away; the list follows when the browser has time.
    const deferredQuery = useDeferredValue(query);
    const deferredFilters = useDeferredValue(activeFilters);
    const visible = useMemo(() => {
        const q = deferredQuery.trim().toLowerCase();
        return logs.filter(l =>
            (q === "" || l.name.toLowerCase().includes(q)) &&
            (deferredFilters.size === 0 || [...deferredFilters].some(f => matchesLogFilter(l, f))) &&
            (activeSources.length === 0 || activeSources.includes(sourceOf(l))) &&
            (routes.length !== 1 || (routes[0] === "with") === logHasRoute(l))
        );
    }, [logs, deferredQuery, deferredFilters, activeSources, routes]);

    // "All" means every log the search and filters show, not only the rendered page.
    const picked = visible.filter(l => checked.has(l.id));
    const allPicked = visible.length > 0 && picked.length === visible.length;
    const toggleAll = () => { setConfirming(false); setChecked(allPicked ? new Set() : new Set(visible.map(l => l.id))); };
    async function deletePicked() {
        if (!onDeleteMany || !picked.length) return;
        setDeleting(true);
        try { await onDeleteMany(picked.map(l => l.id)); setChecked(new Set()); setConfirming(false); }
        finally { setDeleting(false); }
    }
    // Everyday, unless that is what all of them are already.
    const kindForPicked: WorkoutKind = picked.length > 0 && !picked.some(isWorkout) ? "Workout" : "Everyday";
    async function changePicked() {
        if (!onKindMany || !picked.length) return;
        setChanging(true);
        try { await onKindMany(picked.map(l => l.id), kindForPicked); setChecked(new Set()); }
        finally { setChanging(false); }
    }
    const stale = deferredQuery !== query || deferredFilters !== activeFilters;

    // Paging, reset whenever the result list changes. The selected log is always within the page.
    const [shown, setShown] = useState<{ list: LoggedWorkout[]; count: number }>({ list: visible, count: PAGE });
    const selectedIndex = selectedId ? visible.findIndex(l => l.id === selectedId) : -1;
    const count = Math.max(shown.list === visible ? shown.count : PAGE, selectedIndex + 10);

    // Month headers count every workout that matches, not just the rendered page.
    // Everyday activity in a row is one row, except where each log matters: while selecting or searching.
    const collapse = !selecting && deferredQuery.trim() === "";
    const groups = useMemo(() => groupByMonth(visible, l => l.loggedAt).map(g => ({
        key: g.key, label: g.label, total: g.items.filter(isWorkout).length,
        rows: collapse ? collapseEveryday(g.items) : g.items.map((l): LogRow => ({ key: l.id, logs: [l] })),
    })), [visible, collapse]);
    const hasMore = count < groups.reduce((n, g) => n + g.rows.length, 0);
    /** Opened or closed by hand; otherwise a row is open when the log you have open is in it. */
    const [opened, setOpened] = useState<ReadonlyMap<string, boolean>>(new Map());
    const pagedGroups = useMemo(() => {
        let left = count;
        const out: typeof groups = [];
        for (const g of groups) {
            if (left <= 0) break;
            out.push({ ...g, rows: g.rows.slice(0, left) });
            left -= g.rows.length;
        }
        return out;
    }, [groups, count]);

    useEffect(() => {
        const el = sentinelRef.current;
        if (!el || !hasMore) return;
        const io = new IntersectionObserver(entries => {
            if (entries.some(e => e.isIntersecting)) setShown({ list: visible, count: count + PAGE });
        }, { root: listRef.current, rootMargin: "600px 0px" });
        io.observe(el);
        return () => io.disconnect();
    }, [visible, count, hasMore]);

    useEffect(() => {
        if (!selectedId || !listRef.current) return;
        const el = listRef.current.querySelector<HTMLElement>(`[data-id="${selectedId}"]`);
        el?.scrollIntoView({ block: "center", behavior: "smooth" });
    }, [selectedId]);

    const cardOf = (l: LoggedWorkout) => (
        <LogSidebarCard
            key={l.id}
            log={l}
            kind={dominantTypeFromLog(l)}
            cardio={mainCardio(l.exercises, exercises)}
            isActive={l.id === selectedId}
            sync={syncStates?.get(l.id)}
            onSelect={select}
            checked={selecting ? checked.has(l.id) : undefined}
        />
    );

    return (
        <aside className="feature-sidebar">
            <div className="feature-sidebar-header">
                {selecting ? (
                    <div className="feature-sidebar-title-row log-select-bar">
                        {confirming ? (
                            <>
                                <span className="log-select-confirm">{(picked.length === 1 ? t("Delete {count} log? This can't be undone.", { count: picked.length }) : t("Delete {count} logs? This can't be undone.", { count: picked.length }))}</span>
                                <span className="log-select-actions">
                                    <Button size="sm" variant="ghost" onClick={() => setConfirming(false)}>{t("Keep")}</Button>
                                    <Button size="sm" variant="danger" icon={<Trash2 aria-hidden />} busy={deleting} onClick={deletePicked}>{t("Delete")}</Button>
                                </span>
                            </>
                        ) : (
                            <>
                                <Checkbox label={picked.length ? t("{count} selected", { count: picked.length }) : t("Select all")} checked={allPicked}
                                    ref={el => { if (el) el.indeterminate = picked.length > 0 && !allPicked; }} onChange={toggleAll} />
                                <span className="log-select-actions">
                                    {onKindMany && (
                                        <Button size="sm" variant="ghost" iconOnly label={kindForPicked === "Everyday" ? t("Make everyday") : t("Make workouts")}
                                            icon={kindForPicked === "Everyday" ? <Walk aria-hidden /> : <Dumbbell aria-hidden />} disabled={!picked.length} busy={changing} onClick={changePicked} />
                                    )}
                                    <Button size="sm" variant="danger-ghost" iconOnly label={picked.length ? t("Delete {count} selected", { count: picked.length }) : t("Delete selected")} icon={<Trash2 aria-hidden />}
                                        disabled={!picked.length} onClick={() => setConfirming(true)} />
                                    <Button size="sm" variant="ghost" iconOnly label={t("Done selecting")} icon={<Check aria-hidden />} onClick={onStopSelecting} />
                                </span>
                            </>
                        )}
                    </div>
                ) : null}
                <div className="feature-sidebar-tools">
                    <SearchField value={query} onChange={setQuery} placeholder={t("Search")} />
                    <FiltersMenu iconOnly groups={filters} />
                </div>
            </div>
            <div className={`feature-sidebar-list${stale ? " is-stale" : ""}`} ref={listRef} tabIndex={0} role="region" aria-label={t("Workouts")}
                onPointerOver={e => hint(e, 80)} onPointerDown={e => hint(e, 0)} onPointerLeave={() => clearTimeout(hintTimer.current)}>
                {draft && !selecting && (
                    <LogSidebarCard
                        log={draft}
                        kind={dominantTypeFromLog(draft)}
                        cardio={mainCardio(draft.exercises, exercises)}
                        isActive={draft.id === selectedId}
                        isDraft
                        onSelect={select}
                    />
                )}
                {loading ? (
                    <SidebarSkeleton count={12} />
                ) : failed && logs.length === 0 ? (
                    <LoadFailed onRetry={onRetry}>{t("Couldn't load your workouts.")}</LoadFailed>
                ) : visible.length === 0 ? (
                    logs.length === 0
                        ? <EmptyState ghost="rows" rows={4} action={phone && <Button variant="primary" icon={<Plus aria-hidden />} onClick={onStart}>{t("Log workout")}</Button>}>{t("No workouts yet")}</EmptyState>
                        : <EmptyState>{t("No logs match your search.")}</EmptyState>
                ) : (
                    pagedGroups.map(g => (
                        <section key={g.key} className="sidebar-month" aria-label={g.label}>
                            <h3 className="sidebar-month-header">
                                <span className="sidebar-month-label">{g.label}</span>
                                <span className="sidebar-month-count">
                                    {g.total > 0 && (g.total === 1 ? t("{total} workout", { total: g.total }) : t("{total} workouts", { total: g.total }))}
                                </span>
                            </h3>
                            {g.rows.map(r => {
                                if (r.logs.length === 1) return cardOf(r.logs[0]);
                                const open = opened.get(r.key) ?? r.logs.some(l => l.id === selectedId);
                                return (
                                    <Fragment key={r.key}>
                                        <EverydayRunCard logs={r.logs} open={open} onToggle={() => setOpened(m => new Map(m).set(r.key, !open))} />
                                        {open && r.logs.map(cardOf)}
                                    </Fragment>
                                );
                            })}
                        </section>
                    ))
                )}
                {hasMore && <div ref={sentinelRef} className="feature-sidebar-more" aria-hidden />}
            </div>
        </aside>
    );
}

export default memo(LogSideBar);
