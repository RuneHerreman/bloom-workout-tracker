import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CalendarDays, CircleCheck, CircleDashed, Flame, Settings2, SlidersHorizontal, TrendingUp, Upload } from "lucide-react";
import { Salad } from "lucide-react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import HeaderComponent from "../../components/general/HeaderComponent.tsx";
import ModuleOffPage from "../../components/general/ModuleOffPage.tsx";
import Skeleton from "../../components/general/Skeleton.tsx";
import Overlay from "../../components/general/OverlayComponent.tsx";
import { useBelow } from "../../hooks/useBelow.ts";
import { useFeature, usePreferences } from "../../context/PreferencesContext.tsx";
import type { CheckInData, FoodDayData, FoodDayStatus, FoodDaySummaryData, ExpenditureData, FoodEntryData, GetWeeklyCheckInOutput, NextMealData, NutritionTargetsData, StepAdjustmentData } from "./types.ts";
import { localToday } from "../body/api.ts";
import { acceptCheckIn, deleteFoodEntry, getExpenditure, getFoodDay, getFoodDays, getNextMeal, getTargets, getWeeklyCheckIn, setFoodDayStatus, skipCheckIn, getWeeklyProtein } from "./api.ts";
import { foodOutbox, previewsOf, usePendingFoodEntries } from "./outbox.ts";
import { addNutrients, sumNutrients } from "./foodMath.ts";
import { atTime, defaultTime, mondayOf, shiftDate } from "./timeline.ts";
import { canScanBarcodes } from "./barcode.ts";
import WeekStrip from "./components/WeekStrip.tsx";
import DayBars from "./components/DayBars.tsx";
import MealsLeft from "./components/MealsLeft.tsx";
import ExpenditureLine from "./components/ExpenditureLine.tsx";
import Card from "../../components/ui/Card.tsx";
import Menu, { type MenuAction } from "../../components/ui/Menu.tsx";
import FoodTimeline, { type DayEntry } from "./components/FoodTimeline.tsx";
import AddFoodDialog from "./components/AddFoodDialog.tsx";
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
import { nativeDatePicker } from "../../components/ui/pickers.ts";

type Dialog =
    | { kind: "add"; at: Date; scan?: boolean }
    | { kind: "edit"; entry: FoodEntryData }
    | { kind: "targets" }
    | { kind: "goal" }
    | { kind: "edit-check-in"; checkIn: CheckInData }
    | { kind: "actions"; entries: FoodEntryData[]; all: boolean }
    | { kind: "nutrients" }
    | null;

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function dayLabel(date: string, today: string): string {
    if (date === today) return "Today";
    if (date === shiftDate(today, -1)) return "Yesterday";
    if (date === shiftDate(today, 1)) return "Tomorrow";
    const [y, m, d] = date.split("-").map(Number);
    return new Date(y, m - 1, d).toLocaleDateString("en-GB", {
        weekday: "long", day: "numeric", month: "long", ...(String(y) !== today.slice(0, 4) ? { year: "numeric" } : {}),
    });
}

function FoodContent() {
    const today = localToday();
    const [params, setParams] = useSearchParams();
    const asked = params.get("date");
    const date = asked && DATE_RE.test(asked) ? asked : today;
    const setDate = (d: string) => setParams(d === today ? {} : { date: d }, { replace: true });

    const [result, setResult] = useState<{ date: string; day?: FoodDayData; error?: string } | null>(null);
    const [targets, setTargetsState] = useState<NutritionTargetsData | null>(null);
    const [steps, setSteps] = useState<StepAdjustmentData | null>(null);
    // `/food?targets=set` opens the targets dialog straight away.
    const [dialog, setDialog] = useState<Dialog>(() => params.get("targets") === "set" ? { kind: "targets" } : null);
    const [statusBusy, setStatusBusy] = useState(false);
    const [expenditure, setExpenditure] = useState<ExpenditureData | null>(null);
    // Phones: expenditure and the goal sit behind the ⋯ menu, so the pinned totals stay short above the log.
    const phone = useBelow("md");
    const [goalSheet, setGoalSheet] = useState(false);
    const showExpenditure = usePreferences().preferences.feedback.expenditureEstimate;
    const [notice, setNotice] = useState<string | null>(null);
    const [protein, setProtein] = useState<number | null>(null);
    const { insights: showInsights, mutedInsightTopics } = usePreferences().preferences.feedback;
    const showProtein = showInsights && !mutedInsightTopics.includes("Nutrition");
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
            .catch(e => setResult({ date: d, error: (e as { error?: string })?.error ?? "Couldn't load this day." }));
    }, []);

    useEffect(() => { load(date); }, [date, load]);
    const loadTargets = useCallback((d: string) => {
        getTargets(d).then(out => { setTargetsState(out.targets); setSteps(out.steps ?? null); }).catch(() => {});
    }, []);
    useEffect(() => { loadTargets(date); }, [date, loadTargets]);
    // The dialog is open now; drop the query so a reload or Back doesn't open it again.
    useEffect(() => {
        if (params.has("targets")) setParams(p => { p.delete("targets"); return p; }, { replace: true });
    }, [params, setParams]);
    useEffect(() => {
        if (!showCheckIn) return;
        let live = true;
        getWeeklyCheckIn().then(w => { if (live) setWeekly(w); }).catch(() => {});
        return () => { live = false; };
    }, [showCheckIn]);
    // An entry saved offline reached the server: show the server's version of the day.
    useEffect(() => foodOutbox.onSynced(entry => { if (entry.date === date) load(date); }), [date, load]);

    const settled = result?.date === date ? result : null;
    const day = settled?.day ?? null;
    // The strip's rings follow what's logged: ask again when the day changes.
    useEffect(() => {
        let live = true;
        getFoodDays(week, 7).then(days => { if (live) setWeekDays({ week, days }); }).catch(() => {});
        return () => { live = false; };
    }, [week, day, targetsChanged]);

    // Recalculated on the server from what's logged, so ask again whenever the day changes.
    useEffect(() => {
        if (!showExpenditure) return;
        let live = true;
        getExpenditure(today, 1).then(e => { if (live) setExpenditure(e); }).catch(() => {});
        return () => { live = false; };
    }, [showExpenditure, today, day]);

    useEffect(() => {
        if (!showProtein) return;
        let live = true;
        getWeeklyProtein(today).then(g => { if (live) setProtein(g); }).catch(() => {});
        return () => { live = false; };
    }, [showProtein, today]);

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

    // Meals left follow what was logged (and the time of day, as of the last change), so ask again then.
    const loggedKcal = totals.kcal;
    useEffect(() => {
        if (!showMealsLeft || date !== today || !targets) { setNextMeal(null); return; }
        let live = true;
        getNextMeal(date, new Date()).then(plan => { if (live) setNextMeal(plan); }).catch(() => { if (live) setNextMeal(null); });
        return () => { live = false; };
    }, [showMealsLeft, date, today, targets, entries.length, loggedKcal]);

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
            setResult({ date, day: await deleteFoodEntry(date, entry.id) });
        } catch (e) {
            setNotice((e as { error?: string })?.error ?? `Couldn't remove ${entry.name}, try again.`);
        }
    }

    function openTargets() { setNotice(null); setDialog({ kind: "targets" }); }

    /**
     * New targets apply from today on and earlier days keep theirs, so a past day would look unchanged: go to today,
     * where they show, and say so (#121).
     */
    function targetsSaved(message = "New targets from today; earlier days keep theirs.") {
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
                checkInDone("New targets from today; earlier days keep theirs.", true);
            } else {
                await skipCheckIn(checkIn.id);
                checkInDone("Skipped; your targets stay as they are.", false);
            }
        } catch (e) {
            setNotice((e as { error?: string })?.error ?? "Couldn't save the check-in, try again.");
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
    // Everything that isn't today's numbers or the goal lives in the header's ⋯ menu.
    const menuActions: MenuAction[] = [
        ...(phone ? [{ label: "Expenditure and goal", icon: <Flame size={16} />, onSelect: () => setGoalSheet(true) }] : []),
        { label: targets ? "Edit targets by hand" : "Set targets by hand", icon: <SlidersHorizontal size={16} />, onSelect: openTargets },
        ...(planOn && weekly?.goal ? [{ label: "Check-in settings", icon: <Settings2 size={16} />, onSelect: () => { setNotice(null); setDialog({ kind: "goal" }); } }] : []),
        { label: incomplete ? "Mark day as fully logged" : "Not everything is logged", icon: incomplete ? <CircleCheck size={16} /> : <CircleDashed size={16} />,
            disabled: statusBusy, onSelect: () => void changeStatus(incomplete ? "Complete" : "Incomplete") },
        { label: "Nutrition graphs", icon: <TrendingUp size={16} />, onSelect: () => navigate("/insights/calories") },
        { label: "Import from MacroFactor", icon: <Upload size={16} />, onSelect: () => navigate("/import?from=macrofactor") },
    ];
    const goalLines = (
        <>
            {showProtein && protein != null && date === today && <p className="food-muted food-bars-note">Protein this week: {protein} g per kg</p>}
            {showExpenditure && expenditure && <ExpenditureLine expenditure={expenditure} steps={steps} today={date === today} />}
            {checkInBlock && !pendingCheckIn ? checkInBlock : !planOn && (
                <div className="food-checkin-line">
                    <span className="food-muted">{targets ? "Fixed targets" : "No targets for this day"}</span>
                    <button type="button" className="food-text-btn food-action-btn" onClick={openTargets}>{targets ? "Edit targets" : "Set targets"}</button>
                </div>
            )}
        </>
    );
    const barsFoot = (
        <>
            {incomplete && <p className="food-muted food-bars-note">Not everything is logged; this day doesn't count for expenditure.</p>}
            {!phone && goalLines}
        </>
    );
    const label = dayLabel(date, today);
    // Phones: the strip and totals stay pinned while the log scrolls; once you've scrolled further down, the strip folds
    // away and the totals stay (MacroFactor). Only your own scrolling counts: opening the log at "now" scrolls the page
    // too, and that alone mustn't fold it. Measured from where you started (the highest point since), with two
    // thresholds so the fold doesn't flicker at the edge.
    const [folded, setFolded] = useState(false);
    useEffect(() => {
        const main = document.querySelector<HTMLElement>(".app-main");
        if (!main) return;
        let base: number | null = null;
        const start = () => { if (base === null) base = main.scrollTop; };
        const onScroll = () => {
            if (base === null) return;
            base = Math.min(base, main.scrollTop);
            const down = main.scrollTop - base;
            setFolded(f => (f ? down > 24 : down > 80));
        };
        const inputs = ["touchstart", "wheel", "keydown", "pointerdown"] as const;
        inputs.forEach(e => main.addEventListener(e, start, { passive: true }));
        main.addEventListener("scroll", onScroll, { passive: true });
        return () => {
            inputs.forEach(e => main.removeEventListener(e, start));
            main.removeEventListener("scroll", onScroll);
        };
    }, []);
    const dateInput = useRef<HTMLInputElement>(null);
    const dateButton = useRef<HTMLButtonElement>(null);
    // A phone's own date wheel; elsewhere Bloom's calendar under the button.
    const [calendarOpen, setCalendarOpen] = useState(false);
    function openPicker() {
        if (!nativeDatePicker()) { setCalendarOpen(o => !o); return; }
        const input = dateInput.current;
        if (!input) return;
        try { input.showPicker(); } catch { input.focus(); }
    }

    return (
        <div className="insights-page tool-page food-page">
            <HeaderComponent
                title="Food"
                // MacroFactor's title: "Today", or the day short ("Tue 1 Dec"); the strip below shows where in the week it is.
                subtitle={label === "Today" || label === "Yesterday" ? label
                    : new Date(`${date}T12:00:00`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", ...(date.slice(0, 4) !== today.slice(0, 4) ? { year: "numeric" } : {}) })}
                action={
                    <span className="food-page-actions">
                        {/* Every nutrient of the day (vitamins, minerals, the breakdowns), next to the day picker. */}
                        <button type="button" className="food-header-chip"
                            onClick={() => { setNotice(null); setDialog({ kind: "nutrients" }); }}>
                            <Salad size={18} aria-hidden /><span>Nutrients</span>
                        </button>
                        <Menu label="Food actions" actions={menuActions} />
                        <span className="food-date-picker">
                            <button ref={dateButton} type="button" className="food-icon-btn food-date-btn" title="Go to a day" aria-expanded={calendarOpen} onClick={openPicker}>
                                <CalendarDays size={18} aria-hidden /><span className="sr-only">Go to a day</span>
                            </button>
                            <input ref={dateInput} type="date" className="food-date" value={date} tabIndex={-1} aria-hidden
                                onChange={e => { if (DATE_RE.test(e.target.value)) setDate(e.target.value); }} />
                            {calendarOpen && (
                                <DateSheet anchor={dateButton} title="Go to a day" value={date} onClose={() => setCalendarOpen(false)}
                                    onPick={d => { if (DATE_RE.test(d)) setDate(d); }} />
                            )}
                        </span>
                    </span>
                }
            />

            {/* Desktop: the log on the left, the day at a glance in a rail beside it that stays in view. Narrower: one
                column, the day's totals first (MacroFactor's header), then the log, then the details (CSS order). */}
            {phone && goalSheet && (
                <Overlay title="Expenditure and goal" onClose={() => setGoalSheet(false)}>
                    <div className="food-goal-sheet">{goalLines}</div>
                </Overlay>
            )}

            <div className="food-body">
                <div className="food-rail">
                    <div className={`food-top${folded ? " is-folded" : ""}`}>
                        <WeekStrip monday={week} date={date} today={today} days={weekDays?.week === week ? weekDays.days : null}
                            onSelect={setDate} onWeek={setWeek} />
                        {settled || entries.length > 0
                            ? <DayBars totals={totals} targets={targets} foot={barsFoot} />
                            : <Skeleton className="food-skeleton-bars" height="3.5rem" radius="var(--radius-md)" />}
                        {showMealsLeft && date === today && nextMeal && <MealsLeft plan={nextMeal} onAdd={hour => add(hour)} />}
                        {/* At the top, where it's seen on a phone too; always mounted so screen readers announce it. */}
                        <p className="food-notice-line" role="status">{notice}</p>
                    </div>
                    {checkInBlock && pendingCheckIn && (
                        <aside className="food-side" aria-label="Weekly check-in">
                            <Card as="section" className="food-details">{checkInBlock}</Card>
                        </aside>
                    )}
                </div>

                {settled?.error && !day ? (
                    <p className="food-error food-load-error" role="alert">{settled.error}</p>
                ) : !settled && entries.length === 0 ? (
                    <div className="food-log"><Skeleton className="food-skeleton-meal" height="24rem" radius="var(--widget-border-radius)" /></div>
                ) : (
                    <div className="food-log">
                        <FoodTimeline day={date} entries={entries} from={foodTimelineFrom} to={foodTimelineTo}
                            nowHour={date === today ? new Date().getHours() : null}
                            onAdd={add}
                            onScan={scanning ? () => add(null, true) : undefined}
                            onOpen={entry => setDialog({ kind: "edit", entry })}
                            onRemove={entry => { void removeEntry(entry); }}
                            onDiscard={clientId => { void foodOutbox.discard(clientId); }}
                            onActions={(picked, all) => { setNotice(null); setDialog({ kind: "actions", entries: picked, all }); }} />
                    </div>
                )}
            </div>

            {dialog?.kind === "add" && (
                <AddFoodDialog date={date} at={dialog.at} scan={dialog.scan} targets={targets} dayTotals={totals} onClose={() => setDialog(null)}
                    onLogged={status => { setDialog(null); if (status === "synced") load(date); }} />
            )}
            {dialog?.kind === "edit" && (
                <EntryDialog date={date} entry={dialog.entry} targets={targets} dayTotals={totals} onClose={() => setDialog(null)}
                    onChanged={updated => { setDialog(null); setResult({ date, day: updated }); }}
                    onCopied={status => { setDialog(null); if (status === "synced") load(date); }} />
            )}
            {dialog?.kind === "actions" && (
                <CopySaveDialog date={date} today={today} entries={dialog.entries} all={dialog.all}
                    onClose={() => setDialog(null)}
                    onCopied={(to, status) => {
                        setDialog(null);
                        const where = dayLabel(to, today);
                        setNotice(`Copied to ${where === "Today" || where === "Yesterday" ? where.toLowerCase() : where}${status === "queued" ? ", saved on this device until it syncs" : ""}.`);
                        if (to === date) { if (status === "synced") load(date); } else setDate(to);
                    }}
                    onSaved={name => { setDialog(null); setNotice(`Saved “${name}”. Find it under Add.`); }} />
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
                <TargetsDialog targets={dialog.checkIn} from={today} title="Edit this week's targets" saveLabel="Accept"
                    save={edited => acceptCheckIn(dialog.checkIn.id, { from: today, edited })}
                    onClose={() => setDialog(null)}
                    onSaved={() => { setDialog(null); checkInDone("New targets from today; earlier days keep theirs.", true); }} />
            )}
        </div>
    );
}

/** The food log (#107): a day's food against your targets. */
function FoodPage() {
    const on = useFeature("nutrition");
    return on ? <FoodContent /> : <ModuleOffPage title="Food" />;
}

export default FoodPage;
