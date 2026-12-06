import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ChevronLeft, ChevronRight, Upload } from "lucide-react";
import HeaderComponent from "../../components/general/HeaderComponent.tsx";
import ModuleOffPage from "../../components/general/ModuleOffPage.tsx";
import Skeleton from "../../components/general/Skeleton.tsx";
import { useFeature, usePreferences } from "../../context/PreferencesContext.tsx";
import type { CheckInData, FoodDayData, FoodDayStatus, ExpenditureData, FoodEntryData, GetWeeklyCheckInOutput, NutritionTargetsData } from "./types.ts";
import { localToday } from "../body/api.ts";
import { acceptCheckIn, getExpenditure, getFoodDay, getTargets, getWeeklyCheckIn, setFoodDayStatus, skipCheckIn } from "./api.ts";
import { foodOutbox, previewsOf, usePendingFoodEntries } from "./outbox.ts";
import { addNutrients, sumNutrients } from "./foodMath.ts";
import DaySummary from "./components/DaySummary.tsx";
import FoodDayList, { type DayEntry } from "./components/FoodDayList.tsx";
import AddFoodDialog from "./components/AddFoodDialog.tsx";
import EntryDialog from "./components/EntryDialog.tsx";
import TargetsDialog from "./components/TargetsDialog.tsx";
import CopySaveDialog from "./components/CopySaveDialog.tsx";
import GoalDialog from "./components/GoalDialog.tsx";
import CheckInBlock from "./components/CheckInBlock.tsx";
import "../../assets/css/insights-shared.css";
import "../../assets/css/tools-shared.css";
import "./food.css";

type Dialog =
    | { kind: "add"; quick?: boolean }
    | { kind: "edit"; entry: FoodEntryData }
    | { kind: "targets" }
    | { kind: "goal" }
    | { kind: "edit-check-in"; checkIn: CheckInData }
    | { kind: "actions"; entries: FoodEntryData[]; all: boolean }
    | null;

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function shiftDate(date: string, days: number): string {
    const [y, m, d] = date.split("-").map(Number);
    const at = new Date(y, m - 1, d + days);
    return `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, "0")}-${String(at.getDate()).padStart(2, "0")}`;
}

function dayLabel(date: string, today: string): string {
    if (date === today) return "Today";
    if (date === shiftDate(today, -1)) return "Yesterday";
    const [y, m, d] = date.split("-").map(Number);
    return new Date(y, m - 1, d).toLocaleDateString("en-GB", {
        weekday: "long", day: "numeric", month: "long", ...(String(y) !== today.slice(0, 4) ? { year: "numeric" } : {}),
    });
}

function FoodContent() {
    const today = localToday();
    const [params, setParams] = useSearchParams();
    const asked = params.get("date");
    const date = asked && DATE_RE.test(asked) && asked <= today ? asked : today;
    const setDate = (d: string) => setParams(d === today ? {} : { date: d }, { replace: true });

    const [result, setResult] = useState<{ date: string; day?: FoodDayData; error?: string } | null>(null);
    const [targets, setTargetsState] = useState<NutritionTargetsData | null>(null);
    const [dialog, setDialog] = useState<Dialog>(null);
    const [statusBusy, setStatusBusy] = useState(false);
    const [expenditure, setExpenditure] = useState<ExpenditureData | null>(null);
    const showExpenditure = usePreferences().preferences.feedback.expenditureEstimate;
    const [notice, setNotice] = useState<string | null>(null);
    const showCheckIn = usePreferences().preferences.feedback.weeklyCheckIn;
    const [weekly, setWeekly] = useState<GetWeeklyCheckInOutput | null>(null);
    const [checkInBusy, setCheckInBusy] = useState(false);
    const pending = usePendingFoodEntries();

    const load = useCallback((d: string) => {
        getFoodDay(d)
            .then(day => setResult({ date: d, day }))
            .catch(e => setResult({ date: d, error: (e as { error?: string })?.error ?? "Couldn't load this day." }));
    }, []);

    useEffect(() => { load(date); }, [date, load]);
    const loadTargets = useCallback((d: string) => {
        getTargets(d).then(t => setTargetsState(t)).catch(() => {});
    }, []);
    useEffect(() => { loadTargets(date); }, [date, loadTargets]);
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
    // Recalculated on the server from what's logged, so ask again whenever the day changes.
    useEffect(() => {
        if (!showExpenditure) return;
        let live = true;
        getExpenditure(today, 1).then(e => { if (live) setExpenditure(e); }).catch(() => {});
        return () => { live = false; };
    }, [showExpenditure, today, day]);

    const entries: DayEntry[] = useMemo(() => {
        const waiting = pending
            .filter(p => p.date === date)
            .flatMap(p => previewsOf(p).map(e => ({ ...e, pending: p.status, outboxId: p.clientId })))
            .filter(e => !(day?.entries.some(d => d.clientId === e.clientId)));
        return [...(day?.entries ?? []), ...waiting];
    }, [day, pending, date]);
    const totals = useMemo(
        () => addNutrients(day?.totals ?? sumNutrients([]), sumNutrients(entries.filter(e => e.pending).map(e => e.nutrients))),
        [day, entries],
    );

    async function changeStatus(status: FoodDayStatus) {
        setStatusBusy(true);
        try {
            const updated = await setFoodDayStatus(date, status);
            setResult({ date, day: updated });
        } catch { /* the checkbox goes back to what the server has */ }
        setStatusBusy(false);
    }

    const add = (quick = false) => { setNotice(null); setDialog({ kind: "add", quick }); };

    /** A check-in was answered: today's targets changed (or not), and nothing waits any more. */
    function checkInDone(message: string) {
        setWeekly(w => w && { ...w, checkIn: null });
        loadTargets(date);
        setNotice(message);
    }

    async function answer(checkIn: CheckInData, how: "accept" | "skip") {
        setCheckInBusy(true);
        try {
            if (how === "accept") {
                await acceptCheckIn(checkIn.id, { from: today });
                checkInDone("New targets from today; earlier days keep theirs.");
            } else {
                await skipCheckIn(checkIn.id);
                checkInDone("Skipped; your targets stay as they are.");
            }
        } catch (e) {
            setNotice((e as { error?: string })?.error ?? "Couldn't save the check-in, try again.");
        }
        setCheckInBusy(false);
    }

    const pendingCheckIn = weekly?.checkIn ?? null;
    const checkInBlock = showCheckIn && weekly?.enabled && date === today ? (
        <CheckInBlock goal={weekly.goal} checkIn={pendingCheckIn} busy={checkInBusy}
            onGoal={() => { setNotice(null); setDialog({ kind: "goal" }); }}
            onAccept={() => { if (pendingCheckIn) void answer(pendingCheckIn, "accept"); }}
            onSkip={() => { if (pendingCheckIn) void answer(pendingCheckIn, "skip"); }}
            onEdit={() => { if (pendingCheckIn) setDialog({ kind: "edit-check-in", checkIn: pendingCheckIn }); }} />
    ) : null;
    const label = dayLabel(date, today);

    return (
        <div className="insights-page tool-page food-page">
            <HeaderComponent
                title="Food"
                subtitle={label === "Today" || label === "Yesterday" ? `${label}, ${new Date(`${date}T12:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "long" })}` : label}
                action={
                    <div className="food-day-nav">
                        <button type="button" className="food-icon-btn" aria-label="Previous day" onClick={() => setDate(shiftDate(date, -1))}>
                            <ChevronLeft size={16} />
                        </button>
                        <label className="sr-only" htmlFor="food-date">Day</label>
                        <input id="food-date" type="date" className="food-date" value={date} max={today}
                            onChange={e => { if (DATE_RE.test(e.target.value)) setDate(e.target.value); }} />
                        <button type="button" className="food-icon-btn" aria-label="Next day" disabled={date >= today}
                            onClick={() => setDate(shiftDate(date, 1))}>
                            <ChevronRight size={16} />
                        </button>
                    </div>
                }
            />

            <div className="food-body">
                {settled?.error && !day ? (
                    <p className="food-error food-load-error" role="alert">{settled.error}</p>
                ) : !settled && entries.length === 0 ? (
                    <>
                        <Skeleton className="food-skeleton-summary" height="16rem" radius="var(--widget-border-radius)" />
                        <div className="food-meals"><Skeleton className="food-skeleton-meal" height="12rem" radius="var(--widget-border-radius)" /></div>
                    </>
                ) : (
                    <>
                        <DaySummary
                            totals={totals}
                            targets={targets}
                            status={day?.status ?? "Complete"}
                            empty={entries.length === 0}
                            statusBusy={statusBusy}
                            onStatus={changeStatus}
                            onEditTargets={() => setDialog({ kind: "targets" })}
                            onAdd={() => add()}
                            onQuickAdd={() => add(true)}
                            expenditure={showExpenditure ? expenditure : null}
                            checkIn={checkInBlock}
                        />
                        <div className="food-meals">
                            <FoodDayList entries={entries} kcal={totals.kcal} onAdd={() => add()}
                                onOpen={entry => setDialog({ kind: "edit", entry })}
                                onDiscard={clientId => { void foodOutbox.discard(clientId); }}
                                onActions={(picked, all) => { setNotice(null); setDialog({ kind: "actions", entries: picked, all }); }} />
                            <p className="food-notice-line" role="status">{notice}</p>
                            <p className="food-import-line">
                                <Link to="/import?from=macrofactor" className="food-import-link"><Upload size={14} aria-hidden /> Import from MacroFactor</Link>
                            </p>
                        </div>
                    </>
                )}
            </div>

            {dialog?.kind === "add" && (
                <AddFoodDialog date={date} startWithQuickAdd={dialog.quick} onClose={() => setDialog(null)}
                    onLogged={status => { setDialog(null); if (status === "synced") load(date); }} />
            )}
            {dialog?.kind === "edit" && (
                <EntryDialog date={date} entry={dialog.entry} onClose={() => setDialog(null)}
                    onChanged={updated => { setDialog(null); setResult({ date, day: updated }); }} />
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
            {dialog?.kind === "targets" && (
                <TargetsDialog targets={targets} from={today} onClose={() => setDialog(null)}
                    onSaved={() => { setDialog(null); loadTargets(date); }} />
            )}
            {dialog?.kind === "goal" && (
                <GoalDialog goal={weekly?.goal ?? null} today={today} onClose={() => setDialog(null)}
                    onSaved={(goal, checkIn) => {
                        setDialog(null);
                        setWeekly(w => ({ enabled: true, ...w, goal, checkIn: checkIn?.status === "Pending" ? checkIn : null }));
                    }} />
            )}
            {dialog?.kind === "edit-check-in" && (
                <TargetsDialog targets={dialog.checkIn} from={today} title="Edit this week's targets" saveLabel="Accept"
                    save={edited => acceptCheckIn(dialog.checkIn.id, { from: today, edited })}
                    onClose={() => setDialog(null)}
                    onSaved={() => { setDialog(null); checkInDone("New targets from today; earlier days keep theirs."); }} />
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
