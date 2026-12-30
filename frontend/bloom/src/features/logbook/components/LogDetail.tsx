import FuelCheckIn from "../../cardio-fuel/FuelCheckIn.tsx";
import { useState, useEffect, useLayoutEffect, useRef, useMemo } from "react";
import { DndContext, closestCenter, DragOverlay } from "@dnd-kit/core";
import { SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import type { LoggedWorkout, LoggedExercise, LoggedSet, WorkoutKind } from "../api.ts";
import { isWorkout, updateLog, rateLogSession } from "../api.ts";
import { saveNewLog } from "../outbox.ts";
import { isFit } from "../gpxUtils.ts";
import { sessionMinutes, sessionTimes, withLength, type SessionTimes } from "../sessionLength.ts";
import SyncBadge, { type SyncState } from "./SyncBadge.tsx";
import type { Exercise } from "../../exercises/api.ts";
import { toDateInputValue, withDate, formatDate, prefilledFirstSet, resolveHints, findMissingReps, workingSetNumbers, plannedToLogged, planToSets, untouched, type PreviousSetsLookup } from "../logbookUtils.ts";
import ExerciseDragChip from "../../templates/components/ExerciseDragChip.tsx";
import { useExerciseDnd } from "../../templates/hooks/useExerciseDnd.ts";
import { useShortcut } from "../../../hooks/useShortcut.ts";
import { groupFlags, linkWithNext, normalizeGroups, unlinkAfter } from "../../../utils/exerciseGroups.ts";
import LogExerciseCard from "./LogExerciseCard.tsx";
import HeartRateRow from "./HeartRateRow.tsx";
import { WorkoutHrContext, type WorkoutHr } from "../workoutHeartRate.ts";
import { bpmNear, type SetPeak } from "../setPeaks.ts";
import { saveSetPeaks } from "../api.ts";
import { heartRateLoad, routeLoad, trackLoad, routeLinesLoad } from "../logLoads.ts";
import { useLoad } from "../../insights/metric/useLoad.ts";
import LogSummary from "./LogSummary.tsx";
import { summaryTiles } from "../../activity/summaryTiles.ts";
import WorkoutNote from "../../insights/components/WorkoutNote.tsx";
import SessionEffortStat from "./SessionEffortStat.tsx";
import { isSessionRpeEnabled } from "../sessionRpe.ts";
import { useFeature, usePreferences } from "../../../context/PreferencesContext.tsx";
import { assistanceProblem, withLoads } from "../../../utils/bodyweight.ts";
import { useBodyWeight } from "../../body/useBodyWeight.ts";
import { adviceLines } from "../suggestions.ts";
import LogReadView from "./LogReadView.tsx";
import { readOpenReadOnly } from "../logViewPref.ts";
import Button from "../../../components/ui/Button.tsx";
import AddExerciseDialog from "../../templates/components/AddExerciseDialog.tsx";
import SwapExerciseDialog from "../../templates/components/SwapExerciseDialog.tsx";
import { getExercisePlan, getTemplate, updateTemplate } from "../../templates/api.ts";
import { localToday } from "../../body/api.ts";
import { useToast } from "../../../context/ToastContext.tsx";
import { swapLogged } from "../swapExercise.ts";
import { useInjuryFlags } from "../../injuries/useInjuryFlags.ts";
import { Save, Trash2, Plus, BookmarkPlus, Pencil, Rows3, Clock, Calendar, Dumbbell, Walk } from "../../../components/icons/index.tsx";
import Menu from "../../../components/ui/Menu.tsx";
import QuickLogField from "../../quicklog/QuickLogField.tsx";
import { recentExerciseIds } from "../../quicklog/match.ts";
import { useMountEffect } from "../../../hooks/useMountEffect.ts";
import TimePicker, { LengthPicker } from "../../../components/ui/TimePicker.tsx";
import DatePicker from "../../../components/ui/DatePicker.tsx";
import { nativeDatePicker } from "../../../components/ui/pickers.ts";
import TitleInput from "../../../components/ui/TitleInput.tsx";
import { locale } from "../../../i18n/index.ts";
import {t} from "../../../i18n/index.ts";

const NO_LOGS: LoggedWorkout[] = [];
const NO_IDS: string[] = [];

/** "Thu 24 Dec", with the year only when it isn't this one. */
const shortDate = (iso: string) => {
    const d = new Date(`${iso}T00:00:00`);
    return d.toLocaleDateString(locale(), { weekday: "short", day: "numeric", month: "short", year: d.getFullYear() === new Date().getFullYear() ? undefined : "numeric" });
};

interface LogDetailProps {
    log: LoggedWorkout;
    exercises: Record<string, Exercise>;
    /** Shows another log; `changed` when it was just given a file. */
    onOpenLog?: (id: string, changed: boolean) => void;
    onSave: (id: string, name: string, loggedAt: string, note: string | null, exercises: LoggedExercise[], times: SessionTimes) => void;
    onDelete: (id: string) => void;
    onCreateTemplate: (name: string, exercises: LoggedExercise[]) => void;
    onDirtyChange?: (isDirty: boolean, save: () => Promise<void>) => void;
    onExerciseCreated?: (exercise: Exercise) => void;
    userGear?: string[];
    autoFocusTitle?: boolean;
    /** A local, not-yet-saved log: Save creates it on the server. */
    isDraft?: boolean;
    /** Called on every edit of a draft so it can be kept in local storage. */
    onDraftChange?: (draft: LoggedWorkout) => void;
    /**
     * Called once a draft has been saved. `synced`: the server has it and `log.id` is the real id. `queued`: it is
     * saved on this device only (no connection) and `log.id` is the client id until it syncs.
     */
    onDraftSaved?: (log: LoggedWorkout, outcome: "synced" | "queued") => void;
    /** Set for a session logged on this device: waiting for (or refused by) the server, or just accepted. */
    syncState?: SyncState;
    /** Last time's sets per exercise, used to prefill newly added exercises. */
    previousSets?: PreviousSetsLookup;
    /** Every log, for the summary's "vs last time" and records. */
    history?: LoggedWorkout[];
    /** This session was just saved and the user's setting says to ask how hard it was. */
    promptSessionRpe?: boolean;
    /** The prompt was answered or skipped. */
    onSessionRpePromptDone?: () => void;
    /** A saved log was rated (or its rating cleared), so the list can follow. */
    onSessionRpeChange?: (id: string, sessionRpe: number | null) => void;
    /** Makes it everyday activity, or a workout again. Absent: that choice isn't there (the module is off). */
    onKindChange?: (id: string, kind: WorkoutKind) => void;
}

/** An exercise's file is on the server, so it has an analysis; one that was only just attached hasn't. */
const hasAnalysis = (log: LoggedWorkout, ex: LoggedExercise) =>
    log.exercises.some(e => e.order === ex.order && e.exerciseId === ex.exerciseId && (e.gpxData || e.hasRoute));

/** `exercises` with the GPS tracks they miss taken from `source`; the same array when there is nothing to take. */
function fillTracks(exercises: LoggedExercise[], source: LoggedExercise[] = []): LoggedExercise[] {
    let changed = false;
    const next = exercises.map(ex => {
        if (ex.gpxData || !ex.hasRoute) return ex;
        const gpxData = source.find(e => e.order === ex.order && e.exerciseId === ex.exerciseId)?.gpxData;
        if (!gpxData) return ex;
        changed = true;
        return { ...ex, gpxData };
    });
    return changed ? next : exercises;
}

function LogDetail({
    log, exercises, onOpenLog, onSave, onDelete, onCreateTemplate, onDirtyChange, onExerciseCreated,
    userGear, autoFocusTitle, isDraft = false, onDraftChange, onDraftSaved, syncState, previousSets, history = NO_LOGS,
    promptSessionRpe = false, onSessionRpePromptDone, onSessionRpeChange, onKindChange,
}: LogDetailProps) {
    const everyday = !isWorkout(log);
    const initialDate = toDateInputValue(log.loggedAt);
    const initialTime = new Date(log.loggedAt).toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" });
    // Not on the server yet: shown read-only, as the server has nothing to edit. Discard it, or wait for it to sync.
    const unsynced = syncState === "pending" || syncState === "failed";

    // Stable list for the exercise library, so it doesn't re-filter on every render of this view.
    const exerciseList = useMemo(() => Object.values(exercises), [exercises]);
    const recentIds = useMemo(() => recentExerciseIds(history), [history]);
    // The log list leaves the GPS tracks out (megabytes each); this log's own answer brings them. Take them in, or the
    // log looks edited and saving it would drop the route.
    const saved = !isDraft && !unsynced;
    const tracksFrom = saved ? trackLoad(log) : null;
    const withTracks = useLoad(tracksFrom?.key ?? null, () => tracksFrom!.load());
    // Until they are in, each map draws its route's simplified line.
    const cardioOn = useFeature("cardio");
    const lines = useLoad(cardioOn && (tracksFrom || (saved && log.exercises.some(e => isFit(e.gpxData)))) ? routeLinesLoad.key : null, routeLinesLoad.load);
    const [logExercises, setLogExercises] = useState<LoggedExercise[]>(() => fillTracks([...log.exercises].sort((a, b) => a.order - b.order), withTracks.data?.exercises));
    const [name, setName] = useState(log.name);
    const [date, setDate] = useState(initialDate);
    const [time, setTime] = useState(initialTime);
    const initialLength = sessionMinutes(log);
    const [length, setLength] = useState(initialLength);
    // True while the date input holds an impossible day/month (31 November mid-typing).
    const [dateIncomplete, setDateIncomplete] = useState(false);
    // Compact read-only view: per log, starts on when the "open logs read-only" setting is on.
    const [readOnly, setReadOnly] = useState(() => unsynced || (!isDraft && !autoFocusTitle && readOpenReadOnly()));
    // Exercise to scroll to once the editor has rendered (clicked in the read view).
    const [jumpTo, setJumpTo] = useState<number | null>(null);

    useEffect(() => {
        if (jumpTo == null || readOnly) return;
        const card = document.querySelector<HTMLElement>(`[data-exercise-id="${jumpTo}"]`);
        card?.scrollIntoView({ behavior: "smooth", block: "start" });
        card?.querySelector<HTMLInputElement>("section input")?.focus({ preventScroll: true });
        setJumpTo(null);
    }, [jumpTo, readOnly]);

    function editExercise(order: number) {
        if (unsynced) return;
        setReadOnly(false);
        setJumpTo(order);
    }
    const [note, setNote] = useState(log.note ?? "");
    // Rated straight away through its own endpoint (not part of "Save changes"), but sent along with every full save.
    const [sessionRpe, setSessionRpe] = useState<number | null>(log.sessionRpe ?? null);
    // "Never" hides the whole feature here; a rating already on the log is kept untouched.
    const { preferences } = usePreferences();
    // The device recording's heart rate: the summary row, and with per-set heart rate on, each set's peak.
    const perSet = preferences.feedback.setHeartRate;
    // Before the paint, so the map takes its placeholder's place without a frame in between.
    useLayoutEffect(() => {
        setLogExercises(prev => fillTracks(prev, withTracks.data?.exercises ?? log.exercises));
    }, [log.exercises, withTracks.data]);
    const hrFrom = heartRateLoad(log);
    const hr = useLoad(hrFrom?.key ?? null, () => hrFrom!.load());
    // Each track shows as a map in its exercise's card, with its own analysis once saved. With only one track its numbers
    // also lead the summary, like a Strava activity.
    const routeFrom = saved ? routeLoad(log) : null;
    const route = useLoad(routeFrom?.key ?? null, () => routeFrom!.load());
    /** An exercise's line; null once it is clear that it has none. */
    const lineOf = (order: number) => lines.data?.find(r => r.workoutId === log.id && r.exerciseOrder === order)?.polyline
        ?? route.data?.polyline ?? (lines.loading || route.loading ? undefined : null);
    const routeTiles = useMemo(() => (route.data ? summaryTiles(route.data) : undefined), [route.data]);
    const [peaks, setPeaks] = useState<SetPeak[]>(log.recording?.peaks ?? []);
    const hrSets = useMemo(() => log.exercises.flatMap(e => e.sets
        .filter(s => s.type !== "Cardio")
        .map(s => ({
            exerciseOrder: e.order, setOrder: s.order, marker: s.marker, name: exercises[e.exerciseId]?.name ?? t("Exercise"),
            detail: [s.weight != null && `${s.weight} ${(s.weightUnit ?? "kg").toLowerCase()}`, s.reps != null && `× ${s.reps}`, s.duration].filter(Boolean).join(" "),
        }))), [log.exercises, exercises]);
    const workoutHr = useMemo((): WorkoutHr | null => {
        if (!perSet || !log.recording || !hr.data?.points.length || !peaks.length) return null;
        const points = hr.data.points;
        return {
            start: new Date(log.recording.startedAt).getTime(), points, peaks,
            bpmOf: (e, s) => { const p = peaks.find(x => x.exerciseOrder === e && x.setOrder === s); return p ? bpmNear(points, p.second) : null; },
        };
    }, [perSet, log.recording, hr.data, peaks]);
    async function confirmPeaks(next: SetPeak[]) {
        await saveSetPeaks(log.id, next);
        setPeaks(next);
    }
    const suggestionsOn = isDraft && preferences.modules.trainingScience && preferences.feedback.adjustedWeightSuggestions;
    const bodyWeight = useBodyWeight();
    /**
     * An exercise added or swapped into a draft gets the server's plan for it (#89) once that arrives, unless something
     * was typed in the meantime; offline it keeps last time's placeholders.
     */
    function planInto(order: number, exerciseId: string, reps?: number[], rir?: number | null) {
        if (!suggestionsOn) return;
        const previous = previousSets?.(exerciseId, currentLoggedAt());
        void getExercisePlan(exerciseId, localToday(), reps, rir).then(({ weights, exercise }) => {
            if (!weights) return;
            setLogExercises(prev => prev.map(ex => ex.order === order && ex.exerciseId === exerciseId && untouched(ex)
                ? { ...ex, sets: planToSets(exercise, previous) } : ex));
        }, () => {});
    }
    const rpeEnabled = isSessionRpeEnabled(preferences.prompts.sessionRpe) && !isDraft && !unsynced;
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [addExerciseOpen, setAddExerciseOpen] = useState(false);
    const [lastAddedOrder, setLastAddedOrder] = useState<number | null>(null);
    const [swapOrder, setSwapOrder] = useState<number | null>(null);
    // A workout still being filled in; what was done with an injury is done.
    const injuryFlags = useInjuryFlags(isDraft ? logExercises.map(ex => ex.exerciseId) : NO_IDS, date || undefined);
    // Cards keep their sets in local state: a swap or its undo remounts them.
    const [swapped, setSwapped] = useState(0);
    const { showToast } = useToast();
    const [showSticky, setShowSticky] = useState(false);
    const [panelTop, setPanelTop] = useState(0);
    const actionsRef = useRef<HTMLDivElement>(null);
    const bannerRef = useRef<HTMLDivElement>(null);
    const failed = !!error;
    const titleInputRef = useRef<HTMLTextAreaElement>(null);

    useMountEffect(() => {
        if (!autoFocusTitle) return;
        titleInputRef.current?.focus();
        titleInputRef.current?.select();
    });

    const { activeExercise, isDragging, onDragStart, onDragEnd, onDragCancel, dndProps, overlayModifiers } = useExerciseDnd(
        logExercises,
        reordered => { setLogExercises(normalizeGroups(reordered)); setLastAddedOrder(null); },
        // Order, not exerciseId: the same exercise can be logged twice.
        ex => String(ex.order)
    );

    // Canonical shape so optional fields (note/gear/marker) missing on freshly
    // added items compare equal to the server's explicit null / [] values.
    const normalize = (exs: LoggedExercise[]) =>
        [...exs].sort((a, b) => a.order - b.order).map(ex => ({
            exerciseId: ex.exerciseId,
            order: ex.order,
            gpxData: ex.gpxData ?? null,
            note: ex.note?.trim() ? ex.note : null,
            gear: ex.gear ?? [],
            group: ex.group ? { letter: ex.group.letter, position: ex.group.position } : null,
            sets: [...ex.sets].sort((a, b) => a.order - b.order).map(s => ({
                type: s.type, order: s.order, duration: s.duration ?? null,
                distance: s.distance ?? null, distanceUnit: s.distanceUnit ?? null,
                reps: s.reps ?? null, weight: s.weight ?? null, weightUnit: s.weightUnit ?? null,
                rir: s.rir ?? null, marker: s.marker ?? null,
            })),
        }));

    // What's saved, with the tracks fetched apart from the list filled in: taking them in is not an edit.
    const savedExercises = useMemo(() => {
        const fresh = withTracks.data?.exercises;
        if (!fresh) return log.exercises;
        return log.exercises.map(ex => (ex.gpxData || !ex.hasRoute ? ex
            : { ...ex, gpxData: fresh.find(e => e.order === ex.order && e.exerciseId === ex.exerciseId)?.gpxData ?? null }));
    }, [log.exercises, withTracks.data]);

    const hasChanges = name !== log.name
        || date !== initialDate
        || time !== initialTime
        || note !== (log.note ?? "")
        || length !== initialLength
        || JSON.stringify(normalize(logExercises)) !== JSON.stringify(normalize(savedExercises));
    // A draft is always saveable, but never "unsaved": it is kept locally on every edit.
    const canSave = !dateIncomplete && (isDraft ? logExercises.length > 0 || name.trim() !== "" : hasChanges);
    const currentLoggedAt = () => {
        const iso = date === initialDate ? log.loggedAt : withDate(log.loggedAt, date);
        if (time === initialTime || !/^\d{2}:\d{2}$/.test(time)) return iso;
        const at = new Date(iso);
        at.setHours(Number(time.slice(0, 2)), Number(time.slice(3, 5)), 0, 0);
        return at.toISOString();
    };

    const handleSaveRef = useRef(handleSave);
    handleSaveRef.current = handleSave;
    useEffect(() => {
        onDirtyChange?.(!isDraft && hasChanges, () => handleSaveRef.current());
    }, [hasChanges, isDraft]); // eslint-disable-line react-hooks/exhaustive-deps

    useEffect(() => {
        if (!isDraft) return;
        onDraftChange?.({ ...log, name, note: note || null, loggedAt: currentLoggedAt(), exercises: logExercises });
    }, [isDraft, name, note, date, logExercises]); // eslint-disable-line react-hooks/exhaustive-deps

    useEffect(() => {
        // The banner sits above the buttons, so it's the first to scroll away.
        const el = failed ? bannerRef.current : actionsRef.current;
        if (!el) return;
        const panel = el.closest('.panel-detail') as HTMLElement | null;
        const top = Math.max(0, Math.round(panel?.getBoundingClientRect().top ?? 0));
        setPanelTop(top);
        const observer = new IntersectionObserver(
            ([entry]) => setShowSticky(!entry.isIntersecting),
            { rootMargin: `-${top}px 0px 0px 0px`, threshold: 0 }
        );
        observer.observe(el);
        return () => observer.disconnect();
    }, [failed]);


    function handleSetsChange(exerciseOrder: number, sets: LoggedSet[]) {
        setLogExercises(prev =>
            prev.map(ex => ex.order === exerciseOrder ? { ...ex, sets } : ex)
        );
    }

    function handleGpxChange(exerciseOrder: number, gpxData: string | null, startedAt?: string) {
        // A new log that is only this activity happened when the file says, not when it is typed in.
        if (isDraft && startedAt && logExercises.length === 1) {
            setDate(toDateInputValue(startedAt));
            setTime(new Date(startedAt).toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" }));
        }
        setLogExercises(prev =>
            prev.map(ex => ex.order === exerciseOrder ? { ...ex, gpxData } : ex)
        );
    }

    function handleNoteChange(exerciseOrder: number, exNote: string) {
        setLogExercises(prev =>
            prev.map(ex => ex.order === exerciseOrder ? { ...ex, note: exNote } : ex)
        );
    }

    function handleGearChange(exerciseOrder: number, gear: string[]) {
        setLogExercises(prev =>
            prev.map(ex => ex.order === exerciseOrder ? { ...ex, gear } : ex)
        );
    }

    function handleDeleteExercise(exerciseOrder: number) {
        setLogExercises(prev =>
            normalizeGroups(prev.filter(ex => ex.order !== exerciseOrder).map((ex, i) => ({ ...ex, order: i + 1 })))
        );
    }

    /** Only out of this workout; the template and program keep it. */
    function handleLeaveOut(exerciseOrder: number) {
        const before = logExercises;
        const gone = before.find(ex => ex.order === exerciseOrder);
        handleDeleteExercise(exerciseOrder);
        showToast({
            message: t("Left out {name}", { name: exercises[gone?.exerciseId ?? ""]?.name ?? t("exercise") }), actionLabel: t("Undo"),
            onAction: () => { setLogExercises(before); setSwapped(n => n + 1); },
        });
    }

    function handleLinkNext(exerciseOrder: number) {
        setLogExercises(prev => linkWithNext(prev, prev.findIndex(ex => ex.order === exerciseOrder)));
    }

    function handleUnlink(exerciseOrder: number) {
        setLogExercises(prev => unlinkAfter(prev, prev.findIndex(ex => ex.order === exerciseOrder)));
    }

    function handleAddExercise(exerciseId: string, typeHint?: string) {
        const type = typeHint ?? exercises[exerciseId]?.type ?? "Strength";
        // First set = what you did first last time; "Add set" then copies the row above.
        const firstSet = prefilledFirstSet(type, previousSets?.(exerciseId, currentLoggedAt()));
        setLogExercises(prev => [
            ...prev,
            { exerciseId, order: prev.length + 1, sets: [firstSet], gpxData: null, note: null, gear: [] },
        ]);
        setLastAddedOrder(logExercises.length + 1);
        if (type !== "Cardio") planInto(logExercises.length + 1, exerciseId);
        setAddExerciseOpen(false);
    }

    // Quick-log: an exercise typed as "bench 3x8 80" arrives with its sets; a bare name behaves like the library.
    function handleQuickAdd(exercise: Exercise, sets: LoggedSet[]) {
        if (sets.length === 0) { handleAddExercise(exercise.id, exercise.type); return; }
        setLogExercises(prev => [
            ...prev,
            { exerciseId: exercise.id, order: prev.length + 1, sets, gpxData: null, note: null, gear: [], group: null },
        ]);
        setLastAddedOrder(logExercises.length + 1);
    }

    async function handleSwap(replacement: Exercise, alsoTemplate: boolean) {
        const old = logExercises.find(ex => ex.order === swapOrder);
        setSwapOrder(null);
        if (!old) return;
        const before = logExercises;
        const previous = previousSets?.(replacement.id, currentLoggedAt());
        setLogExercises(swapLogged(before, old.order, replacement.id, (plan, order) => plannedToLogged(plan, order, previous)));
        const working = old.sets.filter(s => s.type !== "Cardio" && s.marker !== "WarmUp");
        const reps = working.map(s => s.reps ?? s.hint?.reps).filter((r): r is number => r != null && r > 0);
        if (replacement.type !== "Cardio" && reps.length > 0) planInto(old.order, replacement.id, reps, working[0]?.hint?.rir ?? working[0]?.rir);
        setSwapped(n => n + 1);
        setLastAddedOrder(null);

        let message = t("Swapped for {name}", { name: replacement.name });
        let undoTemplate: (() => Promise<unknown>) | undefined;
        if (alsoTemplate && log.templateId) {
            try {
                const thing = await getTemplate(log.templateId);
                if (thing.exercises.some(e => e.exerciseId === replacement.id)) message += ". The template already has it.";
                else {
                    await updateTemplate(thing.id, thing.name, thing.exercises.map(e =>
                        e.exerciseId === old.exerciseId ? { ...e, exerciseId: replacement.id, note: null, gear: [] } : e));
                    undoTemplate = () => updateTemplate(thing.id, thing.name, thing.exercises);
                    message += t(", in the template too");
                }
            } catch {
                message += t(" for today. The template couldn't be changed.");
            }
        }
        showToast({
            message, actionLabel: t("Undo"), onAction: async () => {
                setLogExercises(before);
                setSwapped(n => n + 1);
                await undoTemplate?.().catch(() => setError(t("The template couldn't be changed back.")));
            },
        });
    }

    useShortcut("s", handleSave, true);
    useShortcut("e", () => { setReadOnly(false); setAddExerciseOpen(true); }, true);
    useShortcut("Enter", () => {
        const focused = document.activeElement;
        if (focused?.tagName === "TEXTAREA") return;
        const card = focused?.closest("[data-exercise-id]");
        const id = card?.getAttribute("data-exercise-id") ?? logExercises.at(-1)?.order.toString();
        if (!id) return;
        const btn = document.querySelector<HTMLButtonElement>(`[data-exercise-id="${id}"] .exercise-footer button`);
        btn?.click();
    }, true);

    async function handleRate(next: number | null) {
        const before = sessionRpe;
        setSessionRpe(next);
        try {
            await rateLogSession(log.id, next);
            onSessionRpeChange?.(log.id, next);
        } catch (e) {
            setSessionRpe(before);
            setError(e instanceof Error ? e.message : t("Couldn't save the rating"));
        }
    }

    async function handleSave() {
        if (saving || !canSave) return;
        setSaving(true);
        setError(null);
        try {
            const missing = findMissingReps(logExercises);
            if (missing) {
                const name = exercises[missing.exercise.exerciseId]?.name ?? t("An exercise");
                const n = workingSetNumbers(missing.exercise.sets)[missing.setIndex];
                setError(n ? t("{name}: fill in the reps for set {n}, or remove it.", { name, n }) : t("{name}: fill in the reps for the warm-up set, or remove it.", { name }));
                // Take the user to the empty field; the banner is out of sight when scrolled down.
                const row = document.querySelectorAll(`[data-exercise-id="${missing.exercise.order}"] .set-row`)[missing.setIndex];
                row?.querySelector<HTMLInputElement>("input")?.focus();
                return;
            }
            const loggedAt = currentLoggedAt();
            const cleaned = resolveHints(logExercises).map(ex => ({ ...ex, note: ex.note?.trim() ? ex.note.trim() : null }));
            const bodyKg = bodyWeight(loggedAt);
            for (const ex of cleaned) {
                const info = exercises[ex.exerciseId];
                if (!info?.bodyweightShare || bodyKg == null) continue;
                const at = ex.sets.findIndex(s => (s.weight ?? 0) < 0 && assistanceProblem(s, info.bodyweightShare!, bodyKg));
                if (at < 0) continue;
                setError(`${info.name}: ${assistanceProblem(ex.sets[at], info.bodyweightShare, bodyKg)}`);
                document.querySelectorAll(`[data-exercise-id="${ex.order}"] .set-row`)[at]?.querySelector<HTMLInputElement>(".weight-cell input")?.focus();
                return;
            }
            const loaded = withLoads(cleaned, exercises, bodyKg);
            const finalName = name.trim() || t("Untitled workout");
            if (isDraft) {
                // Live only while it keeps the date and time it was started at: a back-dated session has no length to record.
                const times = log.startedAt === loggedAt ? sessionTimes(loggedAt, new Date().toISOString()) : {};
                const result = await saveNewLog(finalName, cleaned, note || null, loggedAt, log.templateId, times, log.kind);
                const id = result.status === "synced" ? result.id : result.entry.clientId;
                onDraftSaved?.({ ...log, id, name: finalName, loggedAt, note: note || null, exercises: loaded, advice: null, startedAt: null, endedAt: null, ...times }, result.status);
                return;
            }
            const minutes = length === initialLength ? undefined : length ?? 0;
            await updateLog(log.id, finalName, loggedAt, cleaned, note || null, sessionRpe, minutes);
            // As the server does it: a moved workout takes its times along.
            const shift = Date.parse(loggedAt) - Date.parse(log.loggedAt);
            const moved = (at?: string | null) => (at ? new Date(Date.parse(at) + shift).toISOString() : null);
            const times = minutes === undefined
                ? { startedAt: moved(log.startedAt), endedAt: moved(log.endedAt) }
                : withLength(moved(log.startedAt), loggedAt, minutes);
            setLength(sessionMinutes(times));
            setLogExercises(cleaned);
            onSave(log.id, finalName, loggedAt, note || null, loaded, times);
        } catch (e) {
            setError(e instanceof Error ? e.message : t("Failed to save log"));
        } finally {
            setSaving(false);
        }
    }

    return (
        <div className="detail-view log-detail-view">
            {addExerciseOpen && (
                <AddExerciseDialog
                    exercises={exerciseList}
                    onSelect={e => handleAddExercise(e.id, e.type)}
                    onSaved={onExerciseCreated}
                    onClose={() => setAddExerciseOpen(false)}
                />
            )}

            {swapOrder != null && exercises[logExercises.find(ex => ex.order === swapOrder)?.exerciseId ?? ""] && (
                <SwapExerciseDialog
                    current={exercises[logExercises.find(ex => ex.order === swapOrder)!.exerciseId]!}
                    exercises={exerciseList}
                    present={logExercises.map(ex => ex.exerciseId)}
                    canKeep={!!log.templateId}
                    onSelect={handleSwap}
                    onSaved={onExerciseCreated}
                    onClose={() => setSwapOrder(null)}
                />
            )}

            {error && <div ref={bannerRef} className="error-banner" role="alert">{error}</div>}

            {showSticky && canSave && (
                <div className="sticky-save-bar" style={{ top: panelTop }}>
                    <Button variant="primary" icon={<Save size={14} />} disabled={saving} onClick={handleSave}>{t("Save")}</Button>
                    {/* The banner is out of sight here, and Save would seem to do nothing. */}
                    {error && <p className="error-banner sticky-save-error" aria-hidden>{error}</p>}
                </div>
            )}
            <div className="detail-header">
                {readOnly ? (
                    <h1 className="template-title-input log-read-title">{name || t("Untitled workout")}</h1>
                ) : (
                    <TitleInput ref={titleInputRef} value={name} placeholder={t("Name this workout")} aria-label={t("Workout name")} onChange={setName} />
                )}
                <div className="actions-row" ref={actionsRef}>
                    {readOnly ? (
                        <>
                            {canSave && <Button variant="primary" icon={<Save aria-hidden />} busy={saving} onClick={handleSave}>{t("Save")}</Button>}
                            {!unsynced && <Button icon={<Pencil aria-hidden />} onClick={() => setReadOnly(false)}>{t("Edit")}</Button>}
                        </>
                    ) : (
                        <>
                            {!isDraft && <Button variant="ghost" iconOnly label={t("Compact view")} icon={<Rows3 aria-hidden />} onClick={() => setReadOnly(true)} />}
                            {(canSave || isDraft) && <Button variant="primary" icon={<Save aria-hidden />} busy={saving} disabled={!canSave} onClick={handleSave}>{t("Save")}</Button>}
                        </>
                    )}
                    <Menu actions={[
                        ...(onKindChange && !unsynced ? [{
                            label: everyday ? t("Make it a workout") : t("Make it everyday"), icon: everyday ? <Dumbbell size={16} /> : <Walk size={16} />,
                            onSelect: () => onKindChange(log.id, everyday ? "Workout" : "Everyday"),
                        }] : []),
                        { label: t("Create template from log"), icon: <BookmarkPlus size={16} />, onSelect: () => onCreateTemplate(name, resolveHints(logExercises)) },
                        { label: isDraft ? t("Discard draft") : unsynced ? t("Discard unsynced log") : t("Delete log"), icon: <Trash2 size={16} />, danger: true, onSelect: () => onDelete(log.id) },
                    ]} />
                </div>
            </div>

            {/* When and how long, as pills under the title. */}
            <div className="log-detail-meta">
                {readOnly ? (
                    <span className="log-read-date">{formatDate(currentLoggedAt())}</span>
                ) : (
                    <>
                        <span className="log-pill">
                            {nativeDatePicker() && <><Calendar aria-hidden /><span aria-hidden>{date ? shortDate(date) : t("Pick a date")}</span></>}
                            <DatePicker bare required className={nativeDatePicker() ? "log-pill-input over" : "log-pill-input"} aria-label={t("Workout date")} value={date}
                                onChange={v => { setDateIncomplete(!v); if (v) setDate(v); }} />
                        </span>
                        <span className="log-pill">
                            {nativeDatePicker() && <Clock aria-hidden />}
                            <TimePicker bare required className="log-pill-input" aria-label={t("Workout time")} value={time} onChange={setTime} />
                        </span>
                        {!isDraft && logExercises.some(ex => ex.sets.some(s => s.type !== "Cardio")) && (
                            <span className="log-pill">
                                <LengthPicker bare className="log-pill-input" aria-label={t("Length")} value={length} min={5} max={240}
                                    format={m => t("{count} min", { count: m })} onChange={setLength} />
                            </span>
                        )}
                    </>
                )}
                {everyday && <span className="draft-badge"><Walk size={16} aria-hidden />{t("Everyday")}</span>}
                {isDraft && (
                    <span className="draft-badge" title={t("Kept on this device until you save")}>
                        <Pencil size={16} aria-hidden />{t("Draft")}
                    </span>
                )}
                {syncState && <SyncBadge state={syncState} />}
            </div>

            {/* Wide screens put these beside the exercises; narrower ones stack them above. */}
            <div className="log-columns">
                <div className="log-side">
                    {suggestionsOn && log.advice && (
                        <div className="ui-panel session-advice" role="note">
                            {adviceLines(log.advice).map(line => <p key={line}>{line}</p>)}
                        </div>
                    )}

                    <LogSummary name={name} minutes={isDraft ? null : length} loggedAt={currentLoggedAt()} exercises={logExercises} exerciseInfo={exercises} history={everyday ? NO_LOGS : history} draft={isDraft}
                        routeTiles={routeTiles}
                        routeLoading={route.loading}
                        extraStat={rpeEnabled ? (
                            <SessionEffortStat
                                value={sessionRpe}
                                prompt={promptSessionRpe && sessionRpe === null}
                                onRate={handleRate}
                                onDone={() => onSessionRpePromptDone?.()}
                            />
                        ) : undefined}
                        extraRows={log.recording ? <HeartRateRow log={log} hr={hr.data} loading={hr.loading} perSet={perSet && !isDraft && !unsynced}
                            sets={hrSets} peaks={peaks} onConfirm={confirmPeaks} /> : undefined} />
                </div>

                <div className="log-main">
                    {/* What the session said (the insight line) and what you said about it, above the exercises. */}
                    {!isDraft && !unsynced && <WorkoutNote key={log.id} workoutId={log.id} exercises={exercises} />}
                    {!isDraft && !unsynced && <FuelCheckIn workoutId={log.id} loggedAt={log.loggedAt} exercises={logExercises} />}

                    {readOnly
                        ? note.trim() && <p className="log-read-workout-note">{note}</p>
                        : (
                            <textarea
                                className="log-note-area"
                                rows={1}
                                aria-label={t("Workout note")}
                                placeholder={t("Add a note about this workout…")}
                                value={note}
                                onChange={e => setNote(e.target.value)}
                            />
                        )}
                    {readOnly ? <LogReadView exercises={logExercises} exerciseInfo={exercises} onEditExercise={editExercise} /> : (<>
                    <QuickLogField exercises={exerciseList} recentExerciseIds={recentIds} previousSets={previousSets} onAdd={handleQuickAdd} />

                    <WorkoutHrContext.Provider value={workoutHr}>
                    <DndContext collisionDetection={closestCenter} onDragStart={onDragStart} onDragEnd={onDragEnd} onDragCancel={onDragCancel} {...dndProps}>
                        <div className={`exercise-list${isDragging ? " is-dragging" : ""}`}>
                        <SortableContext items={logExercises.map(ex => String(ex.order))} strategy={verticalListSortingStrategy}>
                            {logExercises.map((ex, i) => (
                                <LogExerciseCard
                                    // Cards keep sets/UI in local state, so remount when a slot gets a different exercise.
                                    key={`${ex.order}-${ex.exerciseId}-${swapped}`}
                                    id={String(ex.order)}
                                    exercise={ex}
                                    exerciseInfo={exercises[ex.exerciseId]}
                                    onSetsChange={handleSetsChange}
                                    onDelete={handleDeleteExercise}
                                    onGpxChange={handleGpxChange}
                                    onOpenLog={onOpenLog}
                                    onNoteChange={handleNoteChange}
                                    onGearChange={handleGearChange}
                                    userGear={userGear}
                                    autoFocus={ex.order === lastAddedOrder}
                                    activityId={saved ? log.id : undefined}
                                    trackLoading={!!ex.hasRoute && !ex.gpxData && withTracks.loading}
                                    trackLine={saved && (isFit(ex.gpxData) || (ex.hasRoute && !ex.gpxData)) ? lineOf(ex.order) : undefined}
                                    analysisTo={saved && hasAnalysis(log, ex) ? `/activities/${log.id}?exercise=${ex.order}` : undefined}
                                    groupFlags={groupFlags(logExercises, i)}
                                    onLinkNext={handleLinkNext}
                                    onUnlink={handleUnlink}
                                    onSwap={isDraft ? setSwapOrder : undefined}
                                    injury={injuryFlags.get(ex.exerciseId)}
                                    onLeaveOut={handleLeaveOut}
                                />
                            ))}
                        </SortableContext>
                        </div>
                        <DragOverlay modifiers={overlayModifiers}>
                            {activeExercise && (
                                <ExerciseDragChip name={exercises[activeExercise.exerciseId]?.name ?? t("Exercise")} sets={activeExercise.sets.length} />
                            )}
                        </DragOverlay>
                    </DndContext>
                    </WorkoutHrContext.Provider>

                    {logExercises.length === 0 && (
                        <div className="log-empty-exercises">
                            <p>{t("No exercises yet.")}</p>
                            <p>{t("Add one and last time's numbers show in grey; leave a field empty to keep them.")}</p>
                        </div>
                    )}
                    <Button variant="secondary" icon={<Plus size={15} />} onClick={() => setAddExerciseOpen(true)}>{t("Add exercise")}</Button>
                    </>)}
                </div>
            </div>
        </div>
    );
}

export default LogDetail;