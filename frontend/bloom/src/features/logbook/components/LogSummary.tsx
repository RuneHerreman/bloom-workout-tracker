import { useMemo, useState } from "react";
import type { ReactNode } from "react";
import type { LoggedExercise, LoggedWorkout } from "../api.ts";
import ChangeArrow from "../../../components/ui/ChangeArrow.tsx";
import type { Exercise } from "../../exercises/api.ts";
import { resolveHints } from "../logbookUtils.ts";
import { withLoads } from "../../../utils/bodyweight.ts";
import { useBodyWeight } from "../../body/useBodyWeight.ts";
import { summarizeSession } from "../sessionSummary.ts";
import { formatVolume } from "../../dashboard/transforms.ts";
import { formatDuration } from "../../insights/analysis.ts";
import BodyMap from "./BodyMap.tsx";
import Skeleton from "../../../components/general/Skeleton.tsx";
import type { Tile } from "../../activity/summaryTiles.ts";
import { ChevronDown } from "../../../components/icons/index.tsx";
import { locale } from "../../../i18n/index.ts";
import {t, tn} from "../../../i18n/index.ts";

const OPEN_KEY = "bloom.logSummary.musclesOpen";
function readOpen(): boolean {
    try { return localStorage.getItem(OPEN_KEY) === "1"; } catch { return false; }
}

const VIEW_KEY = "bloom.logSummary.muscleView";
function readView(): "body" | "list" {
    try { return localStorage.getItem(VIEW_KEY) === "list" ? "list" : "body"; } catch { return "body"; }
}

interface LogSummaryProps {
    name: string;
    loggedAt: string;
    /** The recorded session length; null when there is none. */
    minutes?: number | null;
    exercises: LoggedExercise[];
    exerciseInfo: Record<string, Exercise>;
    /** Every other log, for "vs last time" and records. */
    history: LoggedWorkout[];
    /** One more tile at the end of the stats (a `div` with its own `dt`/`dd`), e.g. the session's effort rating. */
    extraStat?: ReactNode;
    /** More rows under Muscles, in the same style (the recorded heart rate). */
    extraRows?: ReactNode;
    /** A session still being logged: volume, sets and records count only the sets something was typed into. */
    draft?: boolean;
    /** The route's numbers (distance, pace, time, elevation, heart rate): they replace the typed distance and time. */
    routeTiles?: Tile[];
    /** Those numbers are still on their way: their tiles are there, empty. */
    routeLoading?: boolean;
}

/** What nearly every route has besides distance and time. */
const ROUTE_TILES = [t("Avg pace"), "Elevation", "Avg HR"];

/** A set something was typed into (a grey number from last time alone doesn't count yet). */
const typedIn = (set: LoggedExercise["sets"][number]) =>
    set.reps != null || set.weight != null || set.rir != null || set.duration != null || set.distance != null;

/** Muscles listed before "Show all". */
const MUSCLE_ROWS = 6;

const sets = (n: number) => tn(n, "{count} working set", "{count} working sets");

const shortDate = (iso: string) => new Date(iso).toLocaleDateString(locale(), { day: "numeric", month: "short" });
const kg = (n: number) => `${n.toLocaleString("en-GB", { maximumFractionDigits: 1 })} kg`;

/**
 * The session at a glance, above the tables: what it added up to, how it compares
 * with last time, and which muscles took the work. Follows the edits as you type
 * (empty fields count as last time's numbers, as they save).
 */
function LogSummary({ name, loggedAt, minutes = null, exercises, exerciseInfo, history, extraStat, extraRows, draft = false, routeTiles, routeLoading = false }: LogSummaryProps) {
    const [active, setActive] = useState<string | null>(null);
    const [showAll, setShowAll] = useState(false);
    // Closed until asked for, so the sets are near the top; stays how you left it.
    const [open, setOpen] = useState(readOpen);
    function toggleOpen() {
        setOpen(!open);
        try { localStorage.setItem(OPEN_KEY, open ? "0" : "1"); } catch { /* private mode: just don't remember */ }
    }
    // Narrow screens show one of the two; wide ones show both and ignore this.
    const [view, setView] = useState<"body" | "list">(readView);
    function pickView(v: "body" | "list") {
        setView(v);
        try { localStorage.setItem(VIEW_KEY, v); } catch { /* private mode: just don't remember */ }
    }

    const bodyWeight = useBodyWeight();
    const bodyKg = bodyWeight(loggedAt);
    // The plan (every set, grey numbers included) says which muscles; the numbers only count what was done.
    const plan = useMemo(
        () => summarizeSession(name, loggedAt, withLoads(resolveHints(exercises), exerciseInfo, bodyKg), exerciseInfo, history),
        [bodyKg, name, loggedAt, exercises, exerciseInfo, history],
    );
    const done = useMemo(() => {
        if (!draft) return plan;
        const typed = exercises.map(ex => ({ ...ex, sets: ex.sets.filter(typedIn) })).filter(ex => ex.sets.length > 0);
        return summarizeSession(name, loggedAt, withLoads(resolveHints(typed), exerciseInfo, bodyKg), exerciseInfo, history);
    }, [draft, plan, bodyKg, name, loggedAt, exercises, exerciseInfo, history]);
    const s = { ...done, muscles: plan.muscles };

    const hasStrength = plan.workingSets > 0;
    const hasCardio = plan.distanceKm > 0 || plan.minutes > 0;
    if (!hasStrength && !hasCardio && !routeTiles && !routeLoading) return null;

    const volume = formatVolume(s.volumeKg);
    const change = s.previous && s.previous.volumeKg > 0 && s.volumeKg > 0
        ? Math.round(((s.volumeKg - s.previous.volumeKg) / s.previous.volumeKg) * 100)
        : null;
    const maxSets = Math.max(1, ...s.muscles.map(m => m.sets));
    const activeSets = s.muscles.find(m => m.muscle === active)?.sets ?? 0;
    // A mixed session can touch a dozen muscles: the biggest few first, the rest a tap away.
    // The figure always shows every muscle; only the list is cut.
    const hidden = Math.max(0, s.muscles.length - MUSCLE_ROWS);
    const rows = showAll || hidden <= 1 ? s.muscles : s.muscles.slice(0, MUSCLE_ROWS);

    /** Mouse hover picks and clears; a click picks, and a tap on what's picked clears it. */
    function pick(muscle: string | null, how: "hover" | "click", e?: Event) {
        if (how === "hover") { setActive(muscle); return; }
        const isMouse = (e as PointerEvent | undefined)?.pointerType === "mouse";
        setActive(!isMouse && muscle && active === muscle ? null : muscle);
    }

    return (
        <section className="log-summary" aria-label={t("Session summary")}>
            {/* A few numbers with their names, nothing else: whatever has nothing to say is left out. */}
            <dl className="ui-stat-grid log-summary-stats">
                {hasStrength && (
                    <div className="ui-stat">
                        <dt>{t("Volume")}</dt>
                        <dd>{s.volumeKg > 0 ? <>{volume.value}<span className="ui-stat-unit"> {volume.unit === "tonnes" ? "t" : "kg"}</span></> : "–"}
                            {change !== null && s.previous && (
                                <span className="log-summary-delta" title={t("Compared with {value}", { value: shortDate(s.previous.loggedAt) })}>
                                    <span className={`log-summary-change ${change > 0 ? "up" : change < 0 ? "down" : ""}`}>
                                        <ChangeArrow change={change} />{Math.abs(change)}%
                                    </span>
                                    <span className="sr-only">{" "}{t("compared with {value}", { value: shortDate(s.previous.loggedAt) })}</span>
                                </span>
                            )}
                        </dd>
                    </div>
                )}
                {hasStrength && (
                    <div className="ui-stat">
                        <dt>{t("Sets")}</dt>
                        <dd>{draft ? `${s.workingSets} / ${plan.workingSets}` : s.workingSets}</dd>
                    </div>
                )}
                {hasStrength && minutes !== null && (
                    <div className="ui-stat">
                        <dt>{t("Length")}</dt>
                        <dd className="log-summary-text">{formatDuration(minutes)}</dd>
                    </div>
                )}
                {routeTiles?.map(entry => (
                    <div key={entry.label} className="ui-stat">
                        <dt>{entry.label}</dt>
                        <dd>{entry.value}{entry.unit && <span className="ui-stat-unit"> {entry.unit}</span>}</dd>
                    </div>
                ))}
                {!routeTiles && hasCardio && plan.distanceKm > 0 && (
                    <div className="ui-stat">
                        <dt>{t("Distance")}</dt>
                        <dd>{s.distanceKm.toLocaleString("en-GB", { maximumFractionDigits: 1 })}<span className="ui-stat-unit"> km</span></dd>
                    </div>
                )}
                {!routeTiles && hasCardio && plan.minutes > 0 && (
                    <div className="ui-stat">
                        <dt>{t("Time")}</dt>
                        <dd className="log-summary-text">{formatDuration(Math.round(s.minutes))}</dd>
                    </div>
                )}
                {routeLoading && ROUTE_TILES.map(label => (
                    <div key={label} className="ui-stat" aria-busy="true">
                        <dt>{label}</dt>
                        <dd><Skeleton width="3rem" height="1.3em" /></dd>
                    </div>
                ))}
                {s.records.length > 0 && (
                    <div className="ui-stat" title={s.records.map(r => t("{name}: {value} (was {value2})", { name: r.name, value: kg(r.weightKg), value2: kg(r.previousKg) })).join("\n")}>
                        <dt>{s.records.length === 1 ? t("Record") : t("Records")}</dt>
                        <dd className="log-summary-record">{s.records.length}</dd>
                    </div>
                )}
                {extraStat}
            </dl>

            {s.muscles.length > 0 && (
                <button type="button" className="log-summary-disclosure" aria-expanded={open} onClick={toggleOpen}>
                    <span>{t("Muscles")}</span>
                    <span className="log-summary-disclosure-names">
                        {s.muscles.slice(0, 3).map(m => m.muscle).join(", ")}{s.muscles.length > 3 ? ` +${s.muscles.length - 3}` : ""}
                    </span>
                    <ChevronDown size={16} aria-hidden />
                </button>
            )}
            {open && s.muscles.length > 0 && (
                <div className={`log-summary-muscles show-${view}`}>
                    <div className="log-summary-muscles-head">
                        <p className="log-summary-label">{t("Muscles worked")}{" "}<span>{t("· working sets")}</span></p>
                        <div className="log-summary-toggle" role="tablist" aria-label={t("Show muscles as")}>
                            {(["body", "list"] as const).map(v => (
                                <button key={v} type="button" role="tab" aria-selected={view === v}
                                    className={view === v ? "active" : undefined} onClick={() => pickView(v)}>
                                    {v === "body" ? t("Body") : t("List")}
                                </button>
                            ))}
                        </div>
                    </div>
                    <div className="log-summary-muscles-body">
                        <div className="log-summary-map">
                            <BodyMap muscles={s.muscles} highlighted={active ? [active] : []} onPick={pick} />
                            <p className="log-summary-map-caption" aria-live="polite">
                                {active ? <><strong>{active}</strong> · {sets(activeSets)}</> : t("Tap a muscle")}
                            </p>
                        </div>
                        {/* One row per muscle, most sets first: a single workout hits few enough to show them all. */}
                        <ul className={`log-summary-areas${active ? " has-active" : ""}`}>
                            {rows.map(m => (
                                <li key={m.muscle}>
                                    <button type="button"
                                        className={`log-summary-row${active === m.muscle ? " active" : ""}`}
                                        title={`${m.muscle}: ${sets(m.sets)}`}
                                        onPointerEnter={e => e.pointerType === "mouse" && pick(m.muscle, "hover")}
                                        onPointerLeave={e => e.pointerType === "mouse" && pick(null, "hover")}
                                        onClick={e => pick(m.muscle, "click", e.nativeEvent)}>
                                        <span className="log-summary-muscle">{m.muscle}</span>
                                        <span className="log-summary-track"><span style={{ width: `${(m.sets / maxSets) * 100}%` }} /></span>
                                        <span className="log-summary-count">{m.sets}</span>
                                    </button>
                                </li>
                            ))}
                            {hidden > 1 && (
                                <li>
                                    <button type="button" className="log-summary-more" onClick={() => setShowAll(v => !v)}>
                                        {showAll ? t("Show fewer") : t("Show all {count}", { count: s.muscles.length })}
                                    </button>
                                </li>
                            )}
                        </ul>
                    </div>
                </div>
            )}
            {extraRows}
        </section>
    );
}

export default LogSummary;
