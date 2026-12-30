import LoadFailed from "../../components/ui/LoadFailed.tsx";
import HeaderAddButton from "../../components/general/HeaderAddButton.tsx";
import { useEffect, useMemo, useState, useCallback, useRef } from "react";
import { useLocation, useBlocker, useNavigate, useParams } from "react-router-dom";
import { getEverydayLogs, getLogs, createLog, deleteLog, deleteLogs, isWorkout, peekEverydayLogs, peekLogs, logHasRoute, setLogKind } from "./api.ts";
import type { LoggedWorkout, SessionAdvice, WorkoutKind } from "./api.ts";
import type { LoggedExercise } from "./api.ts";
import { searchExercises, peekExercises } from "../exercises/api.ts";
import type { Exercise } from "../exercises/api.ts";
import type { WorkoutTemplate, PlannedSet, TemplateExercise } from "../templates/api.ts";
import { createTemplate, forgetSessionPlans, getSessionPlan, getTemplates } from "../templates/api.ts";
import { getMe, peekMe } from "../auth/api.ts";
import { insightLoad, preloadLog, routeLinesLoad, savesData } from "./logLoads.ts";
import { preload } from "../insights/metric/useLoad.ts";
import { useInsightsOn } from "../insights/useInsights.ts";
import ExportOverlay from "../export/ExportOverlay.tsx";
import HeaderComponent from "../../components/general/HeaderComponent.tsx";
import Button from "../../components/ui/Button.tsx";
import Menu from "../../components/ui/Menu.tsx";
import InboxLink from "../activity-inbox/InboxLink.tsx";
import { useAskEveryday } from "../activity-inbox/useAskEveryday.ts";
import LogSideBar from "./components/LogSideBar.tsx";
import LogDetail from "./components/LogDetail.tsx";
import ReadinessCheckInOverlay from "./components/ReadinessCheckInOverlay.tsx";
import StartSessionOverlay from "./components/StartSessionOverlay.tsx";
import DetailSkeleton from "../../components/general/DetailSkeleton.tsx";
import UnsavedChangesDialog from "../../components/general/UnsavedChangesDialog.tsx";
import { useToast } from "../../context/ToastContext.tsx";
import { Plus, CalendarDays, ChevronLeft, Download, Upload, ListChecks } from "../../components/icons/index.tsx";
import { recapYear } from "../year/api.ts";
import { templateForToday } from "../programs/api.ts";
import { useShortcut } from "../../hooks/useShortcut.ts";
import { buildPreviousSetsLookup, type PreviousSetsLookup, newestFirst, planToExercises, templateToExercises, toDateInputValue } from "./logbookUtils.ts";
import { useBodyWeight } from "../body/useBodyWeight.ts";
import { sessionAdvice } from "./suggestions.ts";
import { getSessionReadiness, saveCheckIn, type CheckInAnswers, type GetSessionReadinessOutput } from "../health/api.ts";
import { entryToLog, logOutbox, useOutboxEntries } from "./outbox.ts";
import type { SessionTimes } from "./sessionLength.ts";
import type { OutboxEntry } from "./outboxCore.ts";
import { withLoads } from "../../utils/bodyweight.ts";
import type { SyncState } from "./components/SyncBadge.tsx";
import { DRAFT_ID, createDraft, isDraftId, loadDraft, loadDraftFromTemplate, saveDraft, saveDraftFromTemplate } from "./drafts.ts";
import { shouldPrompt } from "./sessionRpe.ts";
import { usePreferences, useFeature } from "../../context/PreferencesContext.tsx";
import type { NavState } from "./logbookTypes.ts";
import "./logbook.css";
import {t} from "../../i18n/index.ts";
import { locale } from "../../i18n/index.ts";

const localToday = () => toDateInputValue(new Date().toISOString());

/** Today's readiness; null when it can't be had soon (offline, slow), so it never holds up the start of a session. */
function readinessToday(): Promise<GetSessionReadinessOutput | null> {
    return Promise.race([
        getSessionReadiness(localToday()).catch(() => null),
        new Promise<null>(resolve => setTimeout(() => resolve(null), 2500)),
    ]);
}

/** Logs whose tracks, heart rate and route are fetched ahead: the ones you most likely open. */
const PRELOADED = 5;

const LogbookPage = () => {
    const location = useLocation();
    const navigate = useNavigate();
    const { showToast } = useToast();
    const [selecting, setSelecting] = useState(false);
    const everydayOn = useFeature("everydayActivity");
    const askEveryday = useAskEveryday();
    // Workouts and everyday activity together, also with that module off: a link to one still opens it. What counts or compares
    // takes `workouts`.
    // Render straight from the in-memory cache when it's warm (prefetched or visited before).
    const [logs, setLogs] = useState<LoggedWorkout[]>(() => [...(peekLogs() ?? []), ...(peekEverydayLogs() ?? [])].sort(newestFirst));
    const [draft, setDraftState] = useState<LoggedWorkout | null>(loadDraft);
    const [draftFromTemplate, setDraftFromTemplateState] = useState(loadDraftFromTemplate);
    // The session that was just saved and should be asked how hard it was (until answered or skipped).
    const [rpePromptId, setRpePromptId] = useState<string | null>(null);
    const [exercises, setExercises] = useState<Record<string, Exercise>>(
        () => Object.fromEntries((peekExercises() ?? []).map(e => [e.id, e]))
    );
    // The open log lives in the address (/logbook/:id), so reload reopens it and Back leaves it.
    const selectedId = useParams().id ?? null;
    const [dirtyInfo, setDirtyInfo] = useState<{ save: () => Promise<void>; name: string; date: string } | null>(null);
    // Read at navigation time, so a navigation made right after saving or discarding isn't blocked by stale state.
    const dirtyRef = useRef(false);
    const [dialogSaving, setDialogSaving] = useState(false);
    // Sessions saved on this device that the server doesn't have yet (offline, #74), shown with the saved logs.
    const outboxEntries = useOutboxEntries();
    // Server ids of sessions that synced while this page was open: they show "Synced" until you leave.
    const [syncedIds, setSyncedIds] = useState<ReadonlySet<string>>(new Set());
    const selectedLogRef = useRef<LoggedWorkout | null>(null);
    const selectedIdRef = useRef(selectedId);
    selectedIdRef.current = selectedId;
    const handledTemplateStart = useRef<string | null>(null);

    const blocker = useBlocker(() => dirtyRef.current);
    const navState = location.state as NavState;

    useEffect(() => {
        if (navState?.openStart) setStartOpen(true);
    }, [location.key]); // eslint-disable-line react-hooks/exhaustive-deps

    const [loading, setLoading] = useState(() => peekLogs() === undefined);
    // The server answered: a log that isn't in the list now really isn't there.
    const [settled, setSettled] = useState(false);
    // A log opens once its exercises have their names and muscles too, not as "Unknown exercise" first.
    const [exercisesReady, setExercisesReady] = useState(() => peekExercises() !== undefined);
    // Counts the times the open log turned out newer on the server than the copy it opened with.
    const [refreshed, setRefreshed] = useState(0);
    const [startOpen, setStartOpen] = useState(() => !!navState?.openStart);
    const [newlyCreatedId, setNewlyCreatedId] = useState<string | null>(null);
    const [userGear, setUserGear] = useState<string[]>(() => peekMe()?.gear ?? []);
    const [exportOpen, setExportOpen] = useState(false);

    const [failed, setFailed] = useState(false);
    const fetchLogs = useCallback(async () =>
        // Everyday activity that doesn't load (offline, never fetched before) doesn't take the workouts with it.
        (await Promise.all([getLogs(), getEverydayLogs().catch(() => [])])).flat(), []);
    const loadLogs = useCallback(() => {
        setFailed(false);
        fetchLogs().then(fetchedLogs => {
            const id = selectedIdRef.current;
            const shown = selectedLogRef.current, fresh = fetchedLogs.find(l => l.id === id);
            // It opened from the last visit's copy and was changed elsewhere since: show (and edit) the new one.
            if (shown?.id === id && fresh && !dirtyRef.current && JSON.stringify(shown) !== JSON.stringify(fresh)) setRefreshed(n => n + 1);
            setLogs([...fetchedLogs].sort(newestFirst));
            setLoading(false);
            setSettled(true);
        }).catch(() => { setLoading(false); setSettled(true); setFailed(true); });
    }, [fetchLogs]);
    const retryLogs = () => { setLoading(true); loadLogs(); };

    useEffect(() => {
        loadLogs();
        searchExercises().then(exs => {
            setExercises(Object.fromEntries(exs.map(e => [e.id, e])));
        }).catch(() => null).finally(() => setExercisesReady(true));
        getMe().then(u => setUserGear(u.gear ?? [])).catch(() => null);
    }, [loadLogs]);

    // What a log shows besides its sets, fetched before it opens: for the newest few once the page is quiet, for any other
    // when the pointer rests on it (or the finger lands on it).
    const insightsOn = useInsightsOn();
    const cardioOn = useFeature("cardio");
    const hasRoutes = cardioOn && logs.some(logHasRoute);
    useEffect(() => {
        if (hasRoutes && !savesData()) void preload(routeLinesLoad);
    }, [hasRoutes]);
    useEffect(() => {
        if (loading || savesData()) return;
        let live = true;
        const timer = setTimeout(async () => {
            for (const log of logs.filter(isWorkout).slice(0, PRELOADED)) if (live) await preloadLog(log, insightsOn);
        }, 400);
        return () => { live = false; clearTimeout(timer); };
    }, [loading, logs, insightsOn]);
    const preloadById = useCallback((id: string) => {
        const log = logs.find(l => l.id === id);
        if (log) void preloadLog(log, insightsOn);
    }, [logs, insightsOn]);
    // Opened by its address: the insight line only needs the id, so it doesn't wait for the list.
    useEffect(() => {
        if (insightsOn && selectedIdRef.current && !isDraftId(selectedIdRef.current)) void preload(insightLoad(selectedIdRef.current));
    }, [insightsOn]);

    const bodyWeight = useBodyWeight();
    // The server works out what bodyweight sets really moved; a session it hasn't seen yet needs that done here.
    const entryLog = useCallback((entry: OutboxEntry) => {
        const waiting = entryToLog(entry);
        return { ...waiting, exercises: withLoads(waiting.exercises, exercises, bodyWeight(waiting.loggedAt)) };
    }, [exercises, bodyWeight]);
    const allLogs = useMemo(
        () => [...outboxEntries.map(entryLog), ...logs].sort(newestFirst),
        [outboxEntries, logs, entryLog]
    );
    const workouts = useMemo(() => allLogs.filter(isWorkout), [allLogs]);
    const syncStates = useMemo(() => {
        const states = new Map<string, SyncState>();
        syncedIds.forEach(id => states.set(id, "synced"));
        outboxEntries.forEach(e => states.set(e.clientId, e.status === "failed" ? "failed" : "pending"));
        return states;
    }, [outboxEntries, syncedIds]);

    // An offline session reached the server: it becomes a normal log with its real id (and stays open if it was).
    useEffect(() => logOutbox.onSynced((entry, serverId) => {
        setLogs(prev => prev.some(l => l.id === serverId) ? prev : [{ ...entryLog(entry), id: serverId }, ...prev].sort(newestFirst));
        setSyncedIds(prev => new Set(prev).add(serverId));
        // It was open under its device id: carry on under the real one, in the same history entry.
        if (selectedIdRef.current === entry.clientId) navigate(`/logbook/${serverId}`, { replace: true });
    }), [entryLog, navigate]);

    const setDraft = useCallback((next: LoggedWorkout | null) => {
        setDraftState(next);
        saveDraft(next);
        if (!next) setDraftFromTemplateState(false);
    }, []);

    const setDraftFromTemplate = useCallback((fromTemplate: boolean) => {
        setDraftFromTemplateState(fromTemplate);
        saveDraftFromTemplate(fromTemplate);
    }, []);

    const handleExerciseCreated = useCallback((exercise: Exercise) => {
        setExercises(prev => ({ ...prev, [exercise.id]: exercise }));
    }, []);

    /**
     * Opens a log (or the draft). From the list it adds a history entry, so Back returns to the list; switching from one
     * open log to another replaces that entry, so one Back always leaves the logs instead of stepping through them.
     */
    const showLog = useCallback((id: string) => {
        if (id === selectedIdRef.current) return;
        navigate(`/logbook/${id}`, { replace: selectedIdRef.current !== null });
    }, [navigate]);

    const handleOpenLog = useCallback((id: string, changed: boolean) => {
        showLog(id);
        if (changed) loadLogs();
    }, [showLog, loadLogs]);

    /** Back to a fresh list, replacing the open log's entry. */
    const leaveLog = useCallback(() => navigate("/logbook", { replace: true }), [navigate]);

    const selectedLog = useMemo(
        () => (isDraftId(selectedId) ? draft : allLogs.find(l => l.id === selectedId) ?? null),
        [allLogs, selectedId, draft]
    );
    selectedLogRef.current = selectedLog;

    // With "last session as placeholders" off, new sets start empty instead of showing last time.
    const { preferences } = usePreferences();
    const placeholdersOn = preferences.feedback.lastSessionPlaceholders;
    const previousSets = useMemo<PreviousSetsLookup>(
        () => placeholdersOn
            ? buildPreviousSetsLookup(allLogs, isDraftId(selectedId) ? undefined : selectedId ?? undefined)
            : () => undefined,
        [allLogs, selectedId, placeholdersOn]
    );

    const handleSessionRpeChange = (id: string, sessionRpe: number | null) => {
        setLogs(prev => prev.map(l => l.id === id ? { ...l, sessionRpe } : l));
    };

    const handleSave = (id: string, name: string, loggedAt: string, note: string | null, exercises: LoggedExercise[], times: SessionTimes) => {
        setLogs(prev => prev.map(l => l.id === id ? { ...l, name, loggedAt, note, exercises, ...times } : l).sort(newestFirst));
    };

    // ── Drafts ────────────────────────────────────────────────────────────────

    /** Replaces any existing draft, offering to bring the old one back. */
    const startDraft = useCallback((next: LoggedWorkout, fromTemplate = false) => {
        const previous = draft;
        const previousFromTemplate = draftFromTemplate;
        setDraft(next);
        setDraftFromTemplate(fromTemplate);
        showLog(DRAFT_ID);
        setNewlyCreatedId(`${DRAFT_ID}-${Date.now()}`);
        if (previous && (previous.exercises.length > 0 || previous.name.trim())) {
            showToast({
                message: t("Previous draft “{name}” discarded", { name: previous.name || t("Untitled") }),
                actionLabel: t("Undo"),
                onAction: () => { setDraft(previous); setDraftFromTemplate(previousFromTemplate); showLog(DRAFT_ID); },
            });
        }
    }, [draft, draftFromTemplate, setDraft, setDraftFromTemplate, showToast, showLog]);

    // ── Readiness at the start of a session (#89) ─────────────────────────────

    const scienceOn = preferences.modules.trainingScience;
    const suggestionsOn = scienceOn && preferences.feedback.adjustedWeightSuggestions;
    const checkInPrompt = preferences.prompts.readinessCheckIn;
    // A session waiting for the check-in to be answered or skipped.
    const [checkInFor, setCheckInFor] = useState<{ answer: (a: CheckInAnswers) => Promise<void>; skip: () => void } | null>(null);
    const beginning = useRef(false);

    /**
     * Starts a session: asks the check-in first when the user wants that, and passes on what suggested weights should
     * take into account. Neither ever blocks the start: without a connection they're left out.
     */
    const begin = useCallback((fromTemplate: boolean, start: (advice: SessionAdvice | null) => void) => {
        const ready = (readiness: GetSessionReadinessOutput | null) => {
            setCheckInFor(null);
            setStartOpen(false);
            start(suggestionsOn ? sessionAdvice(allLogs, readiness) : null);
        };
        const ask = scienceOn && shouldPrompt(checkInPrompt, fromTemplate);
        if (!ask && !suggestionsOn) { ready(null); return Promise.resolve(); }
        if (beginning.current) return Promise.resolve();
        beginning.current = true;
        return new Promise<void>(started => {
            const done = (readiness: GetSessionReadinessOutput | null) => { beginning.current = false; ready(readiness); started(); };
            void readinessToday().then(readiness => {
                if (!ask || !readiness || readiness.checkedIn) { done(readiness); return; }
                setStartOpen(false);
                setCheckInFor({
                    answer: async answers => {
                        await saveCheckIn({ date: localToday(), ...answers });
                        // The answer can hold the weights: a plan worked out before it is out of date.
                        forgetSessionPlans();
                        done(await readinessToday() ?? readiness);
                    },
                    skip: () => done(readiness),
                });
            });
        });
    }, [scienceOn, suggestionsOn, checkInPrompt, allLogs]);

    const programsOn = useFeature("programs");
    const handleStartFromTemplate = useCallback(async (chosen: WorkoutTemplate) => {
        return begin(true, async advice => {
            // The server works the session out: the program's week (#156), warm-ups and a weight per set (#89).
            const plan = await getSessionPlan(chosen.id, localToday()).catch(() => null);
            if (plan) {
                startDraft(createDraft(chosen.name, planToExercises(plan, previousSets), plan.advice ?? advice, chosen.id), true);
                return;
            }
            // Offline without a plan kept: this week's sets from the program, no weights.
            const template = programsOn ? await templateForToday(chosen).catch(() => chosen) : chosen;
            startDraft(createDraft(template.name, templateToExercises(template, previousSets, !!advice?.extraRir), advice, template.id), true);
        });
    }, [programsOn, begin, previousSets, startDraft]);

    function handleStartBlank() {
        void begin(false, advice => startDraft(createDraft("", [], advice)));
    }

    function handleResumeDraft() {
        setStartOpen(false);
        showLog(DRAFT_ID);
    }

    // Draft edits are mirrored to state (sidebar) and local storage (survives refresh).
    const handleDraftChange = useCallback((next: LoggedWorkout) => setDraft(next), [setDraft]);

    // The summary is the end of a session: ask how hard it was (per the user's setting), unless it's skipped there.
    const rpeFrequency = preferences.prompts.sessionRpe;

    function handleDraftSaved(saved: LoggedWorkout, outcome: "synced" | "queued") {
        // Everyday activity gets its effort from the heart rate; it can still be rated in the log.
        const ask = isWorkout(saved) && shouldPrompt(rpeFrequency, draftFromTemplate);
        dirtyRef.current = false;
        setDraft(null);
        if (outcome === "queued") {
            // Only on this device for now: the outbox shows it in the list. Rating it needs the server, so no prompt.
            setRpePromptId(null);
            showLog(saved.id);
            showToast({ message: t("“{name}” saved on this device. It syncs when you're back online.", { name: saved.name }) });
            return;
        }
        setRpePromptId(ask ? saved.id : null);
        // The outbox may have listed it already, when it synced.
        setLogs(prev => [saved, ...prev.filter(l => l.id !== saved.id)].sort(newestFirst));
        showLog(saved.id);
        showToast({ message: t("“{name}” saved to your logbook", { name: saved.name }) });
    }

    // "Log workout" on a template page lands here with the template id.
    useEffect(() => {
        const templateId = navState?.startTemplateId;
        if (!templateId || loading || handledTemplateStart.current === location.key) return;
        handledTemplateStart.current = location.key;
        getTemplates().then(async ts => {
            const template = ts.find(each => each.id === templateId);
            if (template) await handleStartFromTemplate(template);
            navigate(template ? `/logbook/${DRAFT_ID}` : "/logbook", { replace: true });
        });
    }, [loading, location.key]); // eslint-disable-line react-hooks/exhaustive-deps

    // ── Delete with undo ──────────────────────────────────────────────────────

    async function handleDelete(id: string) {
        if (isDraftId(id)) {
            const discarded = draft;
            const discardedFromTemplate = draftFromTemplate;
            dirtyRef.current = false;
            setDraft(null);
            if (selectedId === id) leaveLog();
            if (discarded) {
                showToast({
                    message: t("Draft discarded"),
                    actionLabel: t("Undo"),
                    onAction: () => { setDraft(discarded); setDraftFromTemplate(discardedFromTemplate); showLog(DRAFT_ID); },
                });
            }
            return;
        }

        if (outboxEntries.some(e => e.clientId === id)) {
            await logOutbox.discard(id);
            if (selectedId === id) leaveLog();
            showToast({ message: t("Unsynced log discarded") });
            return;
        }

        const removed = logs.find(l => l.id === id);
        if (!removed) return;
        setLogs(prev => prev.filter(l => l.id !== id));
        if (selectedId === id) { dirtyRef.current = false; leaveLog(); }
        try {
            await deleteLog(id);
        } catch {
            setLogs(prev => [removed, ...prev].sort(newestFirst));
            showToast({ message: t("Couldn't delete that log — it's back in your list.") });
            return;
        }
        showToast({
            message: t("“{name}” deleted", { name: removed.name }),
            actionLabel: t("Undo"),
            onAction: async () => {
                // The server copy is gone, so undo re-creates it with the same content.
                const newId = await createLog(removed.name, removed.exercises, removed.note, removed.loggedAt, removed.sessionRpe, removed.templateId, removed, removed.kind);
                const restored = { ...removed, id: newId };
                setLogs(prev => [restored, ...prev].sort(newestFirst));
                showLog(newId);
            },
        });
    }

    /** Deletes many saved logs at once; ones only on this device (not synced yet) are left out. */
    async function handleDeleteMany(ids: string[]) {
        const onServer = new Set(logs.map(l => l.id));
        const doomed = ids.filter(id => onServer.has(id));
        if (!doomed.length) return;
        try {
            const deleted = await deleteLogs(doomed);
            const gone = new Set(doomed);
            setLogs(prev => prev.filter(l => !gone.has(l.id)));
            if (selectedId && gone.has(selectedId)) { dirtyRef.current = false; leaveLog(); }
            showToast({ message: (deleted === 1 ? t("{count} log deleted", { count: deleted }) : t("{count} logs deleted", { count: deleted })) });
        } catch {
            // Some batches may have gone through: reload to show what is really left.
            setLogs((await fetchLogs()).sort(newestFirst));
            showToast({ message: t("Couldn't delete every log; your list shows what's left.") });
        }
    }

    // ── Workout or everyday ───────────────────────────────────────────────────

    /** Changes what saved logs are, a few at a time; returns the ones that changed. */
    async function changeKind(ids: string[], kind: WorkoutKind): Promise<Set<string>> {
        const done = new Set<string>();
        for (let i = 0; i < ids.length; i += 6) {
            const batch = ids.slice(i, i + 6);
            const results = await Promise.allSettled(batch.map(id => setLogKind(id, kind)));
            results.forEach((r, j) => { if (r.status === "fulfilled") done.add(batch[j]); });
        }
        setLogs(prev => prev.map(l => (done.has(l.id) ? { ...l, kind } : l)));
        return done;
    }

    /** One log from its menu, or the ones selected. Logs that only exist on this device yet are left out. */
    async function handleKind(ids: string[], kind: WorkoutKind) {
        if (draft && ids.some(isDraftId)) { setDraft({ ...draft, kind }); return; }
        const changing = logs.filter(l => ids.includes(l.id) && isWorkout(l) !== (kind === "Workout"));
        if (!changing.length) return;
        const done = await changeKind(changing.map(l => l.id), kind);
        if (done.size < changing.length) {
            showToast({ message: changing.length === 1 ? t("Couldn't change that log. Try again.") : t("Couldn't change every log. Try again.") });
            return;
        }
        if (kind === "Everyday" && await askEveryday()) return;
        const name = changing[0].name, count = changing.length;
        showToast({
            message: kind === "Everyday"
                ? count === 1 ? t("“{name}” is everyday now", { name }) : t("{count} logs are everyday now", { count })
                : count === 1 ? t("“{name}” is a workout now", { name }) : t("{count} logs are workouts now", { count }),
            actionLabel: t("Undo"),
            onAction: async () => { await changeKind([...done], kind === "Everyday" ? "Workout" : "Everyday"); },
        });
    }

    async function handleCreateTemplate(name: string, logExercises: LoggedExercise[]) {
        const templateExercises: TemplateExercise[] = [...logExercises]
            .sort((a, b) => a.order - b.order)
            .map(ex => ({
                exerciseId: ex.exerciseId,
                order: ex.order,
                note: ex.note ?? null,
                gear: ex.gear ?? [],
                group: ex.group ?? null,
                sets: [...ex.sets].sort((a, b) => a.order - b.order).map((s, j) => {
                    if (s.type === "Cardio") {
                        return { type: "Cardio" as const, order: j + 1, reps: null,
                            duration: s.duration, distance: s.distance, distanceUnit: s.distanceUnit };
                    }
                    return { type: s.type as PlannedSet["type"], order: j + 1, reps: s.reps,
                        duration: null, distance: null, distanceUnit: null };
                }),
            }));
        await createTemplate(name || t("Untitled template"), templateExercises);
        navigate("/templates");
    }

    // ── Unsaved-changes guard ─────────────────────────────────────────────────

    const handleDirtyChange = useCallback((isDirty: boolean, save: () => Promise<void>) => {
        dirtyRef.current = isDirty;
        if (isDirty) {
            const log = selectedLogRef.current;
            setDirtyInfo({
                save,
                name: log?.name ?? "",
                date: log ? new Date(log.loggedAt).toLocaleDateString(locale(), { month: "short", day: "numeric", year: "numeric" }) : "",
            });
        } else {
            setDirtyInfo(null);
        }
    }, []);

    // Opening another log or leaving is a navigation: the blocker holds it while there are unsaved changes and asks first.
    async function handleDialogSave() {
        setDialogSaving(true);
        try {
            await dirtyInfo?.save();
            proceed();
        } finally {
            setDialogSaving(false);
        }
    }

    function handleDialogDiscard() {
        proceed();
    }

    function handleDialogCancel() {
        if (blocker.state === "blocked") blocker.reset();
    }

    function proceed() {
        dirtyRef.current = false;
        setDirtyInfo(null);
        if (blocker.state === "blocked") blocker.proceed();
    }

    const showDialog = blocker.state === "blocked";

    useShortcut("k", () => { if (!startOpen) setStartOpen(true); }, true);

    return (
        <div className="panel-page logbook-page">
            {showDialog && dirtyInfo && (
                <UnsavedChangesDialog
                    name={dirtyInfo.name}
                    date={dirtyInfo.date}
                    saving={dialogSaving}
                    onSave={handleDialogSave}
                    onDiscard={handleDialogDiscard}
                    onCancel={handleDialogCancel}
                />
            )}
            {exportOpen && <ExportOverlay onClose={() => setExportOpen(false)} />}
            {startOpen && (
                <StartSessionOverlay
                    draft={draft}
                    onFromTemplate={handleStartFromTemplate}
                    onBlank={handleStartBlank}
                    onResumeDraft={handleResumeDraft}
                    onClose={() => setStartOpen(false)}
                />
            )}
            {checkInFor && <ReadinessCheckInOverlay onSubmit={checkInFor.answer} onSkip={checkInFor.skip} />}
            <HeaderComponent
                title={t("Logbook")}
                action={
                    <div className="header-action-group">
                        <InboxLink />
                        <Menu label={t("Logbook actions")} actions={[
                            { label: t("Import workouts"), icon: <Download size={16} />, onSelect: () => navigate("/import") },
                            { label: t("Export workouts"), icon: <Upload size={16} />, onSelect: () => setExportOpen(true) },
                            { label: t("Select logs"), icon: <ListChecks size={16} />, onSelect: () => setSelecting(true) },
                            { label: t("{value} in review", { value: recapYear(new Date()) }), icon: <CalendarDays size={16} />, onSelect: () => navigate(`/year/${recapYear(new Date())}`) },
                        ]} />
                        {/* On phones the tab bar's + is the one primary (it opens the same choice). */}
                        <HeaderAddButton label={t("Log workout")} className="hide-with-tab-bar" onClick={() => setStartOpen(true)} />
                    </div>
                }
                shortcuts={[
                    { keys: "Ctrl+K", label: t("New log") },
                    { keys: "Ctrl+E", label: t("Add exercise") },
                    { keys: "Ctrl+S", label: t("Save") },
                    { keys: "Ctrl+↵", label: t("Add set to focused exercise") },
                ]}
            />
            <div className={`panel-body${selectedId ? " has-selection" : ""}`}>
                <LogSideBar
                    logs={everydayOn ? allLogs : workouts}
                    exercises={exercises}
                    draft={draft}
                    selectedId={selectedId}
                    syncStates={syncStates}
                    loading={loading}
                    failed={failed}
                    onRetry={retryLogs}
                    onSelect={showLog}
                    onStart={() => setStartOpen(true)}
                    onPreload={preloadById}
                    selecting={selecting}
                    onStopSelecting={() => setSelecting(false)}
                    onDeleteMany={handleDeleteMany}
                    onKindMany={everydayOn ? handleKind : undefined}
                />
                <div className="panel-detail">
                    <button className="panel-back-btn" onClick={leaveLog}>
                        <ChevronLeft size={16} />{" "}<span className="ui-label">{t("Logbook")}</span>
                    </button>
                    {selectedLog && (exercisesReady || isDraftId(selectedLog.id)) ? (
                        <LogDetail
                            key={isDraftId(selectedLog.id) ? newlyCreatedId ?? DRAFT_ID : `${selectedLog.id}-${refreshed}`}
                            log={selectedLog}
                            exercises={exercises}
                            onOpenLog={handleOpenLog}
                            onSave={handleSave}
                            onDelete={handleDelete}
                            onCreateTemplate={handleCreateTemplate}
                            onDirtyChange={handleDirtyChange}
                            onExerciseCreated={handleExerciseCreated}
                            userGear={userGear}
                            autoFocusTitle={isDraftId(selectedLog.id) && !selectedLog.name}
                            isDraft={isDraftId(selectedLog.id)}
                            onDraftChange={handleDraftChange}
                            onDraftSaved={handleDraftSaved}
                            syncState={syncStates.get(selectedLog.id)}
                            previousSets={previousSets}
                            history={workouts}
                            promptSessionRpe={selectedLog.id === rpePromptId}
                            onSessionRpePromptDone={() => setRpePromptId(null)}
                            onSessionRpeChange={handleSessionRpeChange}
                            onKindChange={everydayOn ? (id, kind) => void handleKind([id], kind) : undefined}
                        />
                    ) : selectedId && (loading || !settled || !exercisesReady) ? (
                        <DetailSkeleton />
                    ) : failed && logs.length === 0 ? (
                        <LoadFailed onRetry={retryLogs}>{t("Couldn't load your workouts.")}</LoadFailed>
                    ) : selectedId ? (
                        <div className="panel-empty">
                            <p>{t("That log isn't here. It may have been deleted.")}</p>
                            <Button variant="primary" onClick={leaveLog}>{t("Back to the logbook")}</Button>
                        </div>
                    ) : (
                        <div className="panel-empty">
                            <p>{t("Select a log, or start a new one.")}</p>
                            <Button variant="primary" icon={<Plus size={14} />} onClick={() => setStartOpen(true)}>{t("Log workout")}</Button>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
};

export default LogbookPage;
