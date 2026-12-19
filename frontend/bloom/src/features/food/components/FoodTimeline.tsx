import { useEffect, useRef, useState } from "react";
import { CloudOff, Copy, Plus, ScanBarcode, Search, Trash2 } from "../../../components/icons/index.tsx";
import type { FoodEntryData } from "../types.ts";
import { describeAmount, formatKcal, formatMl } from "../foodMath.ts";
import { clockLabel, hourLabel, timelineHours } from "../timeline.ts";
import { FoodIcon } from "./FoodIcon.tsx";
import { useFoodIcons } from "../foodIcons.ts";
import { FoodName, KcalMark, MacroBadges, MacroLine } from "./Macro.tsx";
import {t} from "../../../i18n/index.ts";

/** An entry as the day shows it: from the server, or still waiting on this device. */
export type DayEntry = FoodEntryData & { pending?: "sending" | "pending" | "failed"; outboxId?: string };

interface FoodTimelineProps {
    /** The day shown: the log opens at its first food (or now) once per day. */
    day: string;
    entries: DayEntry[];
    /** The waking hours to always show (from the settings); hours outside them show only when food was eaten then. */
    from: number;
    to: number;
    /** The hour to mark as now (today only). */
    nowHour: number | null;
    onAdd: (hour: number | null) => void;
    /** Open the add sheet on the barcode scanner; left out when there's no camera. */
    onScan?: () => void;
    onOpen: (entry: FoodEntryData) => void;
    /** Remove an entry straight from the log (the hover shortcut; the entry dialog has Remove too). */
    onRemove: (entry: FoodEntryData) => void;
    onDiscard: (clientId: string) => void;
    /** Copy or save entries: the whole day (`all`) or the ones picked. */
    onActions: (entries: FoodEntryData[], all: boolean) => void;
    /** Client ids of what was just logged: scrolled into view and flashed once. */
    highlight?: readonly string[];
}

/**
 * The day hour by hour: each hour can take food (+), and the hours you ate in show their totals and foods. Select
 * picks entries to copy or save.
 */
function FoodTimeline({ day, entries, from, to, nowHour, onAdd, onScan, onOpen, onRemove, onDiscard, onActions, highlight }: FoodTimelineProps) {
    const [selecting, setSelecting] = useState(false);
    const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
    const known = entries.filter(e => !e.pending);
    const chosen = known.filter(e => picked.has(e.id));
    const icons = useFoodIcons();
    const hours = timelineHours(entries, from, to, nowHour ?? 12);

    function toggle(id: string) {
        setPicked(prev => {
            const next = new Set(prev);
            if (next.has(id)) next.delete(id); else next.add(id);
            return next;
        });
    }

    // Open where the day happens (MacroFactor): the first hour with food, or now, at the top instead of 06:00.
    const list = useRef<HTMLOListElement>(null);
    const opened = useRef<string | null>(null);
    useEffect(() => {
        if (opened.current === day || !list.current) return;
        const target = list.current.querySelector<HTMLElement>(".food-hour.has-food, .food-hour.is-now");
        if (!target && entries.length === 0 && nowHour == null) return;
        opened.current = day;
        if (target && window.matchMedia("(max-width: 768px)").matches) target.scrollIntoView({ block: "start" });
    }, [day, entries.length, nowHour]);

    // Just logged: bring the first new row into view (under the pinned totals), once per batch.
    const shown = useRef<readonly string[] | undefined>(undefined);
    useEffect(() => {
        if (!highlight?.length || shown.current === highlight || !list.current) return;
        const row = list.current.querySelector<HTMLElement>(highlight.map(id => `[data-entry="${id}"]`).join(","));
        if (!row) return;
        shown.current = highlight;
        const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        row.scrollIntoView({ block: "nearest", behavior: still ? "auto" : "smooth" });
    }, [highlight, entries]);
    const isNew = (e: DayEntry) => !!highlight?.some(id => id === e.clientId || id === e.id);

    function stopSelecting() { setSelecting(false); setPicked(new Set()); }

    return (
        <section className="food-timeline" aria-labelledby="food-day-heading">
            <header className="food-timeline-head">
                <h2 id="food-day-heading" className="food-timeline-title">{t("Food log")}</h2>
                <span className="food-muted food-timeline-count">
                    {entries.length === 0 ? t("Nothing logged yet") : `${entries.length} ${entries.length === 1 ? "food" : "foods"}`}
                </span>
                {selecting ? (
                    <button type="button" className="food-text-btn food-timeline-more" onClick={stopSelecting}>{t("Cancel")}</button>
                ) : known.length > 0 && (
                    <>
                        {/* The day's actions sit with Select: copy or save everything, or pick entries first. */}
                        <button type="button" className="food-icon-btn food-timeline-more food-copy-day" aria-label={t("Copy or save the day")} title={t("Copy or save the day")}
                            onClick={() => onActions(known, true)}>
                            <Copy size={16} aria-hidden />
                        </button>
                        <button type="button" className="food-text-btn" onClick={() => setSelecting(true)}>{t("Select")}</button>
                    </>
                )}
            </header>

            {/* The main way to add: search, like MacroFactor's search bar. Each hour's + adds at that hour. */}
            {/* Wide: on top of the log. Phones: docked at the bottom, above the tab bar. */}
            {!selecting && (
                <div className="food-search-dock">
                    <div className="food-search-pill">
                        <button type="button" className="food-search-pill-btn" onClick={() => onAdd(null)}>
                            <Search size={18} aria-hidden />{" "}{t("Search for a food")}
                        </button>
                        {onScan && (
                            <button type="button" className="food-search-pill-scan" aria-label={t("Scan a barcode")} onClick={onScan}>
                                <ScanBarcode size={20} aria-hidden />
                            </button>
                        )}
                    </div>
                </div>
            )}

            <ol ref={list} className="food-hours">
                {hours.map(h => (
                    <li key={h.hour} className={`food-hour${h.entries.length ? " has-food" : ""}${h.hour === nowHour ? " is-now" : ""}`}>
                        <div className="food-hour-row">
                            <span className="food-hour-chip">{hourLabel(h.hour)}</span>
                            {!selecting && (
                                <button type="button" className="food-hour-add" aria-label={t("Add food at {value}", { value: hourLabel(h.hour) })} onClick={() => onAdd(h.hour)}>
                                    <Plus size={11} aria-hidden />
                                </button>
                            )}
                            {h.hour === nowHour && h.entries.length === 0 && <span className="food-hour-now">{t("Now")}</span>}
                            {h.entries.length > 0 && <MacroBadges n={h.totals} />}
                        </div>
                        {h.entries.length > 0 && (
                            <ul className="food-hour-entries">
                                {h.entries.map((e, i) => {
                                    // A run of entries eaten at the same minute shows its time once.
                                    const time = e.loggedAt ? clockLabel(new Date(e.loggedAt)) : "";
                                    const prev = i > 0 && h.entries[i - 1].loggedAt ? clockLabel(new Date(h.entries[i - 1].loggedAt)) : null;
                                    return (
                                        <li key={e.clientId ?? e.id} data-entry={e.clientId ?? e.id}
                                            className={`food-entry${e.pending && e.pending !== "sending" ? " is-pending" : ""}${isNew(e) ? " is-new" : ""}`}>
                                            <span className="food-entry-time">{time === prev ? "" : time}</span>
                                            {e.pending ? (
                                                <div className="food-entry-card">
                                                    <EntryText entry={e} icon={e.foodId ? icons.get(e.foodId) : undefined} />
                                                    {e.pending !== "sending" && (
                                                        <span className={`food-sync-tag${e.pending === "failed" ? " failed" : ""}`}>
                                                            <CloudOff size={13} aria-hidden /> {e.pending === "failed" ? t("Couldn't sync") : t("Saved on device")}
                                                        </span>
                                                    )}
                                                    {e.pending === "failed" && (
                                                        <button type="button" className="food-text-btn" onClick={() => onDiscard(e.outboxId ?? e.id)}>{t("Discard")}</button>
                                                    )}
                                                </div>
                                            ) : selecting ? (
                                                <label className="food-entry-card food-entry-pick">
                                                    <input type="checkbox" checked={picked.has(e.id)} onChange={() => toggle(e.id)} />
                                                    <EntryText entry={e} icon={e.foodId ? icons.get(e.foodId) : undefined} />
                                                </label>
                                            ) : (
                                                <>
                                                    <button type="button" className="food-entry-card food-entry-btn" onClick={() => onOpen(e)}>
                                                        <EntryText entry={e} icon={e.foodId ? icons.get(e.foodId) : undefined} />
                                                    </button>
                                                    {/* With a mouse: hover a card for a quick remove. Touch: swipe the card left. */}
                                                    <button type="button" className="food-entry-remove" aria-label={t("Remove {name}", { name: e.name })} title={t("Remove")} onClick={() => onRemove(e)}>
                                                        <Trash2 size={15} aria-hidden />
                                                    </button>
                                                </>
                                            )}
                                        </li>
                                    );
                                })}
                            </ul>
                        )}
                    </li>
                ))}
            </ol>

            {selecting ? (
                <div className="food-select-bar">
                    <span className="food-muted">{t("{count} selected", { count: chosen.length })}</span>
                    <button type="button" className="button-component green food-primary" disabled={chosen.length === 0}
                        onClick={() => { onActions(chosen, chosen.length === known.length); stopSelecting(); }}>
                        {t("Copy or save")}
                    </button>
                </div>
            ) : null}
        </section>
    );
}

function EntryText({ entry, icon }: { entry: FoodEntryData; icon?: string }) {
    const n = entry.nutrients;
    if (entry.isWater && entry.grams != null) {
        // Water is an amount, not a meal: no macros, no calories.
        return (
            <>
                <span className="food-entry-icon"><FoodIcon name={entry.name} icon={icon} size={24} /></span>
                <span className="food-entry-text">
                    <span className="food-entry-name"><FoodName name={entry.name} brand={entry.brand} /></span>
                </span>
                <span className="food-entry-kcal"><b>{formatMl(entry.grams)}</b></span>
            </>
        );
    }
    return (
        <>
            {/* MacroFactor's food picture: what it is (from its name), in its main macro's colour. */}
            <span className="food-entry-icon"><FoodIcon name={entry.name} icon={icon} size={24} /></span>
            <span className="food-entry-text">
                <span className="food-entry-name"><FoodName name={entry.name} brand={entry.brand} /></span>
                <span className="food-entry-meta">
                    <MacroLine n={n} />
                    <span className="food-entry-amount">· {describeAmount(entry, { source: false })}{entry.source ? ` · ${entry.source}` : ""}</span>
                </span>
            </span>
            <span className="food-entry-kcal"><b>{formatKcal(n.kcal)}</b><KcalMark /></span>
        </>
    );
}

export default FoodTimeline;
