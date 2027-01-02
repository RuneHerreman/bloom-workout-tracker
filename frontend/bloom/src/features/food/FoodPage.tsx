import InfoHint from "../../components/general/InfoHint.tsx";
import Button from "../../components/ui/Button.tsx";
import LoadFailed from "../../components/ui/LoadFailed.tsx";
import { type CSSProperties, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CalendarDays, CircleCheck, CirclePartial, FileInput, Goal, ListChecks, Settings2, SlidersHorizontal, TrendingUp, Upload, Nutrition } from "../../components/icons/index.tsx";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import HeaderComponent from "../../components/general/HeaderComponent.tsx";
import ModuleOffPage from "../../components/general/ModuleOffPage.tsx";
import Skeleton, { SkeletonRows } from "../../components/general/Skeleton.tsx";
import Overlay from "../../components/general/OverlayComponent.tsx";
import { useBelow } from "../../hooks/useBelow.ts";
import { useFeature, usePreferences } from "../../context/PreferencesContext.tsx";
import { useToast } from "../../context/ToastContext.tsx";
import type { CheckInData, FoodDayData, FoodDayStatus, FoodDaySummaryData, ExpenditureData, FoodEntryData, GetWeeklyCheckInOutput, NextMealData, NutritionTargetsData } from "./types.ts";
import type { RecipeDraft } from "./recipeDraft.ts";
import { pickRecipeFile, readRecipeFile } from "./recipeShare.ts";
import { useToday } from "../../hooks/useToday.ts";
import { acceptCheckIn, deleteFoodEntry, getExpenditure, getFoodDay, getFoodDays, getNextMeal, getPicks, getTargets, getWeeklyCheckIn, setFoodDayStatus, skipCheckIn } from "./api.ts";
import { foodOutbox, previewsOf, queueFoodEntry, usePendingFoodEntries } from "./outbox.ts";
import { addNutrients, formatKcal, sumNutrients } from "./foodMath.ts";
import { atTime, defaultTime, mondayOf, shiftDate } from "./timeline.ts";
import { canScanBarcodes } from "./barcode.ts";
import WeekStrip from "./components/WeekStrip.tsx";
import DayBars from "./components/DayBars.tsx";
import MealsLeft from "./components/MealsLeft.tsx";
import Card from "../../components/ui/Card.tsx";
import Menu, { type MenuAction } from "../../components/ui/Menu.tsx";
import FoodTimeline, { type DayEntry } from "./components/FoodTimeline.tsx";
import AddFoodDialog, { type Logged } from "./components/AddFoodDialog.tsx";
import EntryDialog from "./components/EntryDialog.tsx";
import TargetsDialog from "./components/TargetsDialog.tsx";
import NutrientsDialog from "./components/NutrientsDialog.tsx";
import CopySaveDialog from "./components/CopySaveDialog.tsx";
import GoalDialog from "./components/GoalDialog.tsx";
import CheckInBlock from "./components/CheckInBlock.tsx";
import "../../assets/css/insights-shared.css";
import "../../assets/css/tools-shared.css";
import "./food.css";
import { DateSheet } from "../../components/ui/DatePicker.tsx";
import { locale } from "../../i18n/index.ts";
import {t} from "../../i18n/index.ts";

type Dialog =
    | { kind: "add"; at: Date; scan?: boolean; library?: "recipes" | "meals"; edit?: { id: string; draft?: RecipeDraft } }
    | { kind: "edit"; entry: FoodEntryData }
    | { kind: "targets" }
    | { kind: "goal" }
    | { kind: "edit-check-in"; checkIn: CheckInData }
    | { kind: "actions"; entries: FoodEntryData[]; all: boolean }
    | { kind: "nutrients" }
    | null;

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function dayLabel(date: string, today: string): string {
    if (date === today) return t("Today");
    if (date === shiftDate(today, -1)) return t("Yesterday");
    if (date === shiftDate(today, 1)) return t("Tomorrow");
    const [y, m, d] = date.split("-").map(Number);
    return new Date(y, m - 1, d).toLocaleDateString(locale(), {
        weekday: "long", day: "numeric", month: "long", ...(String(y) !== today.slice(0, 4) ? { year: "numeric" } : {}),
    });
}

function FoodContent() {
    const [params, setParams] = useSearchParams();
    // `/food?targets=set` opens the targets dialog straight away.
    // `/food?library=meals` opens the add sheet on that part of the library; with `&edit=<id>` (or `new`) in the editor.
    const [dialog, setDialog] = useState<Dialog>(() => {
        const library = params.get("library");
        if (library === "recipes" || library === "meals") return { kind: "add", at: new Date(), library, edit: params.has("edit") ? { id: params.get("edit")! } : undefined };
        return params.get("targets") === "set" ? { kind: "targets" } : null;
    });
    const { today, refresh } = useToday(dialog !== null);
    const asked = params.get("date");
    const date = asked && DATE_RE.test(asked) ? asked : today;
    const setDate = (d: string) => setParams(d === today ? {} : { date: d }, { replace: true });

    const [result, setResult] = useState<{ date: string; day?: FoodDayData; error?: string } | null>(null);
    const [targets, setTargetsState] = useState<NutritionTargetsData | null>(null);
    const [statusBusy, setStatusBusy] = useState(false);
    const [expenditure, setExpenditure] = useState<ExpenditureData | null>(null);
    // Phones: the goal sits behind the ⋯ menu, so the pinned totals stay short above the log.
    const phone = useBelow("md");
    const [goalSheet, setGoalSheet] = useState(false);
    const showExpenditure = usePreferences().preferences.feedback.expenditureEstimate;
    const [notice, setNotice] = useState<string | null>(null);
    const { showToast } = useToast();
    /** Client ids of what was just logged: the log scrolls to them and flashes them once. */
    const [justLogged, setJustLogged] = useState<readonly string[]>([]);
    const showCheckIn = usePreferences().preferences.feedback.weeklyCheckIn;
    const [weekly, setWeekly] = useState<GetWeeklyCheckInOutput | null>(null);
    const [checkInBusy, setCheckInBusy] = useState(false);
    const pending = usePendingFoodEntries();
    const { foodTimelineFrom, foodTimelineTo } = usePreferences().preferences.loggingAids;
    const showMealsLeft = usePreferences().preferences.feedback.foodSuggestions;
    const [nextMeal, setNextMeal] = useState<NextMealData | null>(null);
    const [week, setWeek] = useState(() => mondayOf(date));
    const [weekDays, setWeekDays] = useState<{ week: string; days: FoodDaySummaryData[] } | null>(null);
    /** Bumped when the targets change, so the strip's rings follow them (#121). */
    const [targetsChanged, setTargetsChanged] = useState(0);
    useEffect(() => { setWeek(mondayOf(date)); }, [date]);

    const load = useCallback((d: string) => {
        getFoodDay(d)
            .then(day => setResult({ date: d, day }))
            .catch(e => setResult({ date: d, error: (e as { error?: string })?.error ?? t("Couldn't load this day.") }));
    }, []);

    useEffect(() => { load(date); }, [date, load]);
    // Back in the app: what another device logged meanwhile. Quietly: the day on screen stays when it can't be reached.
    useEffect(() => {
        if (refresh === 0) return;
        let live = true;
        getFoodDay(date).then(day => { if (live) setResult({ date, day }); }).catch(() => {});
        return () => { live = false; };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [refresh]);
    const loadTargets = useCallback((d: string) => {
        getTargets(d).then(out => setTargetsState(out.targets)).catch(() => {});
    }, []);
    useEffect(() => { loadTargets(date); }, [date, loadTargets]);
    // The dialog is open now; drop the query so a reload or Back doesn't open it again.
    useEffect(() => {
        if (params.has("targets") || params.has("library"))
            setParams(p => { p.delete("targets"); p.delete("library"); p.delete("edit"); return p; }, { replace: true });
    }, [params, setParams]);
    useEffect(() => {
        if (!showCheckIn) return;
        let live = true;
        getWeeklyCheckIn().then(w => { if (live) setWeekly(w); }).catch(() => {});
        return () => { live = false; };
    }, [showCheckIn]);
    // What the add sheet opens with, asked ahead (and again after a change), so it's there on the first tap.
    useEffect(() => {
        if (result?.date === date && !result.error) void getPicks(date, defaultTime(date, today), today, showMealsLeft);
    }, [result, date, today, showMealsLeft]);
    // An entry saved offline reached the server: show the server's version of the day.
    useEffect(() => foodOutbox.onSynced(entry => { if (entry.date === date) load(date); }), [date, load]);
    // The server refused something logged optimistically: take all of it off the day again (a plate or meal is one
    // request, so it goes as a whole) and say so. Offline it just waits; only a refusal ends up here.
    useEffect(() => {
        const refused = pending.filter(p => p.status === "failed");
        if (refused.length === 0) return;
        for (const p of refused) {
            const shown = previewsOf(p);
            void foodOutbox.discard(p.clientId);
            const what = shown.length === 1 ? shown[0].name : t("{count} foods", { count: shown.length });
            showToast({ message: t("Couldn't log {what}: {reason}", { what, reason: p.error ?? t("the server refused it") }), duration: 8000 });
        }
    }, [pending, showToast]);

    const settled = result?.date === date ? result : null;
    const day = settled?.day ?? null;
    // The strip's rings follow what's logged: ask again when the day changes.
    useEffect(() => {
        let live = true;
        getFoodDays(week, 7).then(days => { if (live) setWeekDays({ week, days }); }).catch(() => {});
        return () => { live = false; };
    }, [week, day, targetsChanged]);

    // The targets dialog suggests from it. Recalculated on the server from what's logged, so ask again when the day changes.
    useEffect(() => {
        if (!showExpenditure) return;
        let live = true;
        getExpenditure(today, 1).then(e => { if (live) setExpenditure(e); }).catch(() => {});
        return () => { live = false; };
    }, [showExpenditure, today, day]);

    const entries: DayEntry[] = useMemo(() => {
        const waiting = pending
            .filter(p => p.date === date)
            // Still on its first try while online: on its way, not "saved on device" (that's for offline or a retry).
            .flatMap(p => previewsOf(p).map(e => ({ ...e, pending: p.status === "pending" && p.attempts === 0 && navigator.onLine ? "sending" as const : p.status, outboxId: p.clientId })))
            .filter(e => !(day?.entries.some(d => d.clientId === e.clientId)));
        return [...(day?.entries ?? []), ...waiting];
    }, [day, pending, date]);
    const totals = useMemo(
        () => addNutrients(day?.totals ?? sumNutrients([]), sumNutrients(entries.filter(e => e.pending).map(e => e.nutrients))),
        [day, entries],
    );

    // Meals left follow what was logged and the time of day, so ask again when either moves on.
    const loggedKcal = totals.kcal;
    useEffect(() => {
        if (!showMealsLeft || date !== today || !targets) { setNextMeal(null); return; }
        let live = true;
        getNextMeal(date, new Date()).then(plan => { if (live) setNextMeal(plan); }).catch(() => { if (live) setNextMeal(null); });
        return () => { live = false; };
    }, [showMealsLeft, date, today, targets, entries.length, loggedKcal, refresh]);

    async function changeStatus(status: FoodDayStatus) {
        setStatusBusy(true);
        try {
            const updated = await setFoodDayStatus(date, status);
            setResult({ date, day: updated });
        } catch { /* the checkbox goes back to what the server has */ }
        setStatusBusy(false);
    }

    const add = (hour: number | null, scan = false) => {
        setNotice(null);
        setDialog({ kind: "add", at: hour == null ? defaultTime(date, today) : atTime(date, hour), scan });
    };
    const scanning = useMemo(() => canScanBarcodes(), []);

    // The phone's + sheet opens the add sheet (or the scanner) here; the state is used once, then cleared.
    const location = useLocation();
    const navigate = useNavigate();
    const fromNav = location.state as { addFood?: boolean; scan?: boolean; notice?: string } | null;
    useEffect(() => {
        if (!fromNav?.addFood && !fromNav?.notice) return;
        navigate(location.pathname + location.search, { replace: true, state: null });
        // Back from the macro calculator with a new plan: say so, and fetch the check-in it made.
        if (fromNav.notice) {
            setNotice(fromNav.notice);
            getWeeklyCheckIn().then(setWeekly).catch(() => {});
            return;
        }
        add(null, !!fromNav.scan);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [fromNav]);

    /** The log's hover shortcut: the same as Remove in the entry dialog. */
    async function removeEntry(entry: FoodEntryData) {
        setNotice(null);
        try {
            removed(entry, await deleteFoodEntry(date, entry.id));
        } catch (e) {
            setNotice((e as { error?: string })?.error ?? t("Couldn't remove {name}, try again.", { name: entry.name }));
        }
    }

    /** Removed (here or in the entry dialog): show the day without it, and offer to put it back where it was. */
    function removed(entry: FoodEntryData, updated: FoodDayData) {
        setResult({ date: updated.date, day: updated });
        const on = updated.date;
        showToast({
            message: t("Removed {name}", { name: entry.name }),
            actionLabel: t("Undo"),
            onAction: async () => {
                const body = entry.foodId
                    ? { foodId: entry.foodId, grams: entry.grams, servingName: entry.servingName, servingCount: entry.servingCount }
                    : { name: entry.name, nutrients: entry.nutrients };
                const preview = { name: entry.name, brand: entry.brand, foodId: entry.foodId, grams: entry.grams, servingName: entry.servingName,
                    servingCount: entry.servingCount, nutrients: entry.nutrients, per100G: entry.per100G, loggedAt: entry.loggedAt };
                const clientId = await queueFoodEntry(on, { ...body, loggedAt: entry.loggedAt }, preview);
                setJustLogged([clientId]);
            },
        });
    }

    /** Logged from the add sheet: confirm it with an Undo, and show it in the log. */
    function logged(status: "synced" | "queued", what: Logged) {
        setDialog(null);
        const on = what.date ?? date;
        // Logged on another day (picked in the sheet's When): go there, so you see it land.
        if (on !== date) setDate(on);
        else if (status === "synced") load(date);
        if (what.clientIds.length === 0) return;
        setJustLogged(what.clientIds);
        const name = what.names.length === 1 ? what.names[0] : t("{count} foods", { count: what.names.length });
        showToast({
            message: t("Logged {name} · {value} kcal", { name, value: formatKcal(what.kcal) }),
            actionLabel: t("Undo"),
            onAction: async () => {
                // Still on this device: drop it there. On the server already: delete it there.
                const ids = new Set(what.clientIds);
                // A plate or meal is one outbox request holding several entries: drop the requests that hold these.
                const waiting = foodOutbox.snapshot().filter(p => previewsOf(p).some(e => ids.has(e.clientId ?? e.id)));
                await Promise.all(waiting.map(p => foodOutbox.discard(p.clientId).catch(() => {})));
                const day = await getFoodDay(on);
                let latest = day;
                for (const e of day.entries.filter(x => x.clientId && ids.has(x.clientId))) latest = await deleteFoodEntry(on, e.id);
                setResult({ date: on, day: latest });
            },
        });
    }

    function openTargets() { setNotice(null); setDialog({ kind: "targets" }); }

    /**
     * New targets apply from today on and earlier days keep theirs, so a past day would look unchanged: go to today,
     * where they show, and say so (#121).
     */
    function targetsSaved(message = t("New targets from today; earlier days keep theirs.")) {
        setTargetsChanged(n => n + 1);
        if (date === today) loadTargets(date); else setDate(today);
        setNotice(message);
    }

    /** A check-in was answered: today's targets changed (or not), and nothing waits any more. */
    function checkInDone(message: string, changed: boolean) {
        setWeekly(w => w && { ...w, checkIn: null });
        if (changed) targetsSaved(message); else setNotice(message);
    }

    async function answer(checkIn: CheckInData, how: "accept" | "skip") {
        setCheckInBusy(true);
        try {
            if (how === "accept") {
                await acceptCheckIn(checkIn.id, { from: today });
                checkInDone(t("New targets from today; earlier days keep theirs."), true);
            } else {
                await skipCheckIn(checkIn.id);
                checkInDone(t("Skipped; your targets stay as they are."), false);
            }
        } catch (e) {
            setNotice((e as { error?: string })?.error ?? t("Couldn't save the check-in, try again."));
        }
        setCheckInBusy(false);
    }

    const pendingCheckIn = weekly?.checkIn ?? null;
    const planOn = showCheckIn && !!weekly?.enabled;
    const checkInBlock = planOn && date === today ? (
        <CheckInBlock goal={weekly.goal} checkIn={pendingCheckIn} busy={checkInBusy}
            onAccept={() => { if (pendingCheckIn) void answer(pendingCheckIn, "accept"); }}
            onSkip={() => { if (pendingCheckIn) void answer(pendingCheckIn, "skip"); }}
            onEdit={() => { if (pendingCheckIn) setDialog({ kind: "edit-check-in", checkIn: pendingCheckIn }); }} />
    ) : null;
    const incomplete = day?.status === "Incomplete";
    /** A recipe someone shared, into the editor to check and save. */
    async function importRecipe() {
        const file = await pickRecipeFile();
        if (!file) return;
        try {
            const draft = await readRecipeFile(file);
            setDialog({ kind: "add", at: defaultTime(date, today), library: "recipes", edit: { id: "new", draft } });
        } catch (e) {
            showToast({ message: (e as Error).message });
        }
    }

    // Everything that isn't today's numbers or the goal lives in the header's ⋯ menu.
    const menuActions: MenuAction[] = [
        ...(phone ? [{ label: t("Goal"), icon: <Goal size={16} />, onSelect: () => setGoalSheet(true) }] : []),
        { label: targets ? t("Edit targets by hand") : t("Set targets by hand"), icon: <SlidersHorizontal size={16} />, onSelect: openTargets },
        ...(planOn && weekly?.goal ? [{ label: t("Check-in settings"), icon: <Settings2 size={16} />, onSelect: () => { setNotice(null); setDialog({ kind: "goal" }); } }] : []),
        { label: incomplete ? t("Mark day as fully logged") : t("Mark day as incomplete"), icon: incomplete ? <CircleCheck size={16} /> : <CirclePartial size={16} />,
            disabled: statusBusy, onSelect: () => void changeStatus(incomplete ? "Complete" : "Incomplete") },
        { label: t("Shopping list"), icon: <ListChecks size={16} />, onSelect: () => navigate("/food/shopping") },
        { label: t("Import recipe"), icon: <FileInput size={16} />, onSelect: () => void importRecipe() },
        { label: t("Nutrition graphs"), icon: <TrendingUp size={16} />, onSelect: () => navigate("/insights/calories") },
        { label: t("Import from MacroFactor"), icon: <Upload size={16} />, onSelect: () => navigate("/import?from=macrofactor") },
    ];
    const goalLines = (
        <>
            {checkInBlock && !pendingCheckIn ? checkInBlock : !planOn && (
                <div className="food-checkin-line">
                    <span className="food-muted">{targets ? t("Fixed targets") : t("No targets for this day")}</span>
                    <Button variant="link" onClick={openTargets}>{targets ? t("Edit targets") : t("Set targets")}</Button>
                </div>
            )}
        </>
    );
    const barsFoot = (
        <>
            {incomplete && <p className="food-muted food-bars-note">{t("Not fully logged")}{" "}<InfoHint label={t("Not fully logged")}><p>{t("Not everything is logged; this day doesn't count for expenditure.")}</p></InfoHint></p>}
            {!phone && goalLines}
        </>
    );
    const label = dayLabel(date, today);
    // Phones: the strip and totals stay pinned while the log scrolls; once you've scrolled further down, the strip folds
    // away and the totals stay (MacroFactor). Only your own scrolling counts: opening the log at "now" scrolls the page
    // too, and that alone mustn't fold it. Measured from where you started (the highest point since), with two
    // thresholds so the fold doesn't flicker at the edge. Folding pins the block higher by the strip's height (in rem)
    // and leaves the page as tall as it was: a page that shrinks pulls the log up, and that would unfold it again.
    const [folded, setFolded] = useState(0);
    const top = useRef<HTMLDivElement>(null);
    useEffect(() => {
        const main = document.querySelector<HTMLElement>(".app-main");
        if (!main) return;
        let base: number | null = null;
        const start = () => { if (base === null) base = main.scrollTop; };
        const onScroll = () => {
            if (base === null) return;
            base = Math.min(base, main.scrollTop);
            const down = main.scrollTop - base;
            const strip = top.current?.firstElementChild, rest = strip?.nextElementSibling;
            if (!strip || !rest) return;
            const height = (rest.getBoundingClientRect().top - strip.getBoundingClientRect().top) / parseFloat(getComputedStyle(document.documentElement).fontSize);
            setFolded(f => (down > (f ? 24 : 80) ? height : 0));
        };
        const inputs = ["touchstart", "wheel", "keydown", "pointerdown"] as const;
        inputs.forEach(e => main.addEventListener(e, start, { passive: true }));
        main.addEventListener("scroll", onScroll, { passive: true });
        return () => {
            inputs.forEach(e => main.removeEventListener(e, start));
            main.removeEventListener("scroll", onScroll);
        };
    }, []);
    const dateButton = useRef<HTMLButtonElement>(null);
    const [calendarOpen, setCalendarOpen] = useState(false);
    return (
        <div className="insights-page tool-page food-page">
            <HeaderComponent
                title={t("Food")}
                // MacroFactor's title: "Today", or the day short ("Tue 1 Dec"); the strip below shows where in the week it is.
                subtitle={label === t("Today") || label === t("Yesterday") ? label
                    : new Date(`${date}T12:00:00`).toLocaleDateString(locale(), { weekday: "short", day: "numeric", month: "short", ...(date.slice(0, 4) !== today.slice(0, 4) ? { year: "numeric" } : {}) })}
                action={
                    <span className="food-page-actions">
                        {/* Every nutrient of the day (vitamins, minerals, the breakdowns), next to the day picker. */}
                        <Button variant="soft" className="food-header-chip" icon={<Nutrition aria-hidden />}
                            onClick={() => { setNotice(null); setDialog({ kind: "nutrients" }); }}>{t("Nutrients")}</Button>
                        <Menu label={t("Food actions")} actions={menuActions} />
                        <span className="food-date-picker">
                            <Button variant="ghost" iconOnly icon={<CalendarDays size={18} aria-hidden />} ref={dateButton} className="food-date-btn" label={t("Go to a day")} aria-expanded={calendarOpen} onClick={() => setCalendarOpen(o => !o)} />
                            {calendarOpen && (
                                <DateSheet anchor={dateButton} title={t("Go to a day")} value={date} onClose={() => setCalendarOpen(false)}
                                    onPick={d => { if (DATE_RE.test(d)) setDate(d); }} />
                            )}
                        </span>
                    </span>
                }
            />

            {/* Desktop: the log on the left, the day at a glance in a rail beside it that stays in view. Narrower: one
                column, the day's totals first (MacroFactor's header), then the log, then the details (CSS order). */}
            {phone && goalSheet && (
                <Overlay title={t("Goal")} onClose={() => setGoalSheet(false)}>
                    <div className="food-goal-sheet">{goalLines}</div>
                </Overlay>
            )}

            <div className="page-body food-body">
                <div className="food-rail">
                    <div ref={top} className={`ui-card food-top${folded ? " is-folded" : ""}`} style={{ "--food-strip": `${folded}rem` } as CSSProperties}>
                        <WeekStrip monday={week} date={date} today={today} days={weekDays?.week === week ? weekDays.days : null}
                            onSelect={setDate} onWeek={setWeek} />
                        {settled || entries.length > 0
                            ? <DayBars totals={totals} targets={targets} foot={barsFoot} />
                            : <Skeleton height="3.5rem" radius="var(--radius-md)" />}
                        {showMealsLeft && date === today && nextMeal && <MealsLeft plan={nextMeal} onAdd={hour => add(hour)} />}
                        {/* At the top, where it's seen on a phone too; always mounted so screen readers announce it. */}
                        <p className="ui-field-hint" role="status">{notice}</p>
                    </div>
                    {checkInBlock && pendingCheckIn && (
                        <aside className="food-side" aria-label={t("Weekly check-in")}>
                            <Card as="section" className="food-details">{checkInBlock}</Card>
                        </aside>
                    )}
                </div>

                {settled?.error && !day ? (
                    <LoadFailed onRetry={() => { setResult(null); load(date); }}>{t("Couldn't load this day.")}</LoadFailed>
                ) : !settled && entries.length === 0 ? (
                    <div className="food-log food-timeline">
                        <header className="food-timeline-head"><h2 className="ui-section-title food-timeline-title">{t("Food log")}</h2></header>
                        <SkeletonRows count={5} height="3.5rem" label={t("Loading")} />
                    </div>
                ) : (
                    <div className="food-log">
                        <FoodTimeline day={date} entries={entries} from={foodTimelineFrom} to={foodTimelineTo}
                            nowHour={date === today ? new Date().getHours() : null}
                            onAdd={add}
                            onScan={scanning ? () => add(null, true) : undefined}
                            onOpen={entry => setDialog({ kind: "edit", entry })}
                            onRemove={entry => { void removeEntry(entry); }}
                            onDiscard={clientId => { void foodOutbox.discard(clientId); }}
                            highlight={justLogged}
                            onActions={(picked, all) => { setNotice(null); setDialog({ kind: "actions", entries: picked, all }); }} />
                    </div>
                )}
            </div>

            {dialog?.kind === "add" && (
                <AddFoodDialog date={date} at={dialog.at} scan={dialog.scan} library={dialog.library} edit={dialog.edit} targets={targets} dayTotals={totals} onClose={() => setDialog(null)}
                    onLogged={logged} />
            )}
            {dialog?.kind === "edit" && (
                <EntryDialog date={date} entry={dialog.entry} targets={targets} dayTotals={totals} onClose={() => setDialog(null)}
                    onChanged={updated => { setDialog(null); setResult({ date, day: updated }); }}
                    onRemoved={updated => { const entry = dialog.entry; setDialog(null); removed(entry, updated); }}
                    onCopied={status => { setDialog(null); if (status === "synced") load(date); }} />
            )}
            {dialog?.kind === "actions" && (
                <CopySaveDialog date={date} today={today} entries={dialog.entries} all={dialog.all}
                    onClose={() => setDialog(null)}
                    onCopied={(to, status) => {
                        setDialog(null);
                        const where = dayLabel(to, today);
                        setNotice(status === "queued" ? t("Copied to {where}, saved on this device until it syncs.", { where }) : t("Copied to {where}.", { where }));
                        if (to === date) { if (status === "synced") load(date); } else setDate(to);
                    }}
                    onSaved={name => { setDialog(null); setNotice(t("Saved “{name}”. Find it under Add.", { name })); }} />
            )}
            {dialog?.kind === "nutrients" && (
                <NutrientsDialog dayLabel={label} monday={week} totals={totals} coverage={day?.coverage} targets={targets} date={date} today={today} onClose={() => setDialog(null)} />
            )}
            {dialog?.kind === "targets" && (
                <TargetsDialog targets={targets?.average ?? targets} from={today} onClose={() => setDialog(null)}
                    suggest={{ expenditureKcal: showExpenditure ? expenditure?.kcal ?? null : null, goal: showCheckIn ? weekly?.goal ?? null : null }}
                    onGoal={showCheckIn ? () => setDialog({ kind: "goal" }) : undefined}
                    onSaved={() => { setDialog(null); targetsSaved(); }} />
            )}
            {dialog?.kind === "goal" && (
                <GoalDialog goal={weekly?.goal ?? null} today={today} onClose={() => setDialog(null)}
                    onSaved={(goal, checkIn) => {
                        setDialog(null);
                        // The training-day split may have changed today's targets.
                        setTargetsChanged(n => n + 1);
                        loadTargets(date);
                        setWeekly(w => ({ enabled: true, ...w, goal, checkIn: checkIn?.status === "Pending" ? checkIn : null }));
                    }} />
            )}
            {dialog?.kind === "edit-check-in" && (
                <TargetsDialog targets={dialog.checkIn} from={today} title={t("Edit this week's targets")} saveLabel="Accept"
                    save={edited => acceptCheckIn(dialog.checkIn.id, { from: today, edited })}
                    onClose={() => setDialog(null)}
                    onSaved={() => { setDialog(null); checkInDone(t("New targets from today; earlier days keep theirs."), true); }} />
            )}
        </div>
    );
}

/** The food log (#107): a day's food against your targets. */
function FoodPage() {
    const on = useFeature("nutrition");
    return on ? <FoodContent /> : <ModuleOffPage setting="nutrition" title={t("Food")} />;
}

export default FoodPage;
