import { useEffect, useMemo, useState, useCallback, useRef } from "react";
import { useLocation, useBlocker, useNavigate } from "react-router-dom";
import { getLogs, createLog, deleteLog, peekLogs } from "./api.ts";
import type { LoggedWorkout, SessionAdvice } from "./api.ts";
import type { LoggedExercise } from "./api.ts";
import { searchExercises, peekExercises } from "../exercises/api.ts";
import type { Exercise } from "../exercises/api.ts";
import type { WorkoutTemplate, PlannedSet, TemplateExercise } from "../templates/api.ts";
import { createTemplate, getTemplates } from "../templates/api.ts";
import { getMe, peekMe } from "../auth/api.ts";
import ExportOverlay from "../export/ExportOverlay.tsx";
import HeaderComponent from "../../components/general/HeaderComponent.tsx";
import Button from "../../components/general/ButtonComponent.tsx";
import LogSideBar from "./components/LogSideBar.tsx";
import LogDetail from "./components/LogDetail.tsx";
import ReadinessCheckInOverlay from "./components/ReadinessCheckInOverlay.tsx";
import StartSessionOverlay from "./components/StartSessionOverlay.tsx";
import DetailSkeleton from "../../components/general/DetailSkeleton.tsx";
import UnsavedChangesDialog from "../../components/general/UnsavedChangesDialog.tsx";
import { useToast } from "../../context/ToastContext.tsx";
import { Plus, ChevronLeft, Download, Upload } from "lucide-react";
import { useShortcut } from "../../hooks/useShortcut.ts";
import { buildPreviousSetsLookup, type PreviousSetsLookup, newestFirst, templateToExercises, toDateInputValue } from "./logbookUtils.ts";
import { useBodyWeight } from "../body/useBodyWeight.ts";
import { buildSuggester, sessionAdvice } from "./suggestions.ts";
import { getSessionReadiness, saveCheckIn, type CheckInAnswers, type GetSessionReadinessOutput } from "../health/api.ts";
import { entryToLog, logOutbox, useOutboxEntries } from "./outbox.ts";
import type { OutboxEntry } from "./outboxCore.ts";
import { withLoads } from "../../utils/bodyweight.ts";
import type { SyncState } from "./components/SyncBadge.tsx";
import { DRAFT_ID, createDraft, isDraftId, loadDraft, loadDraftFromTemplate, saveDraft, saveDraftFromTemplate } from "./drafts.ts";
import { shouldPrompt } from "./sessionRpe.ts";
import { usePreferences } from "../../context/PreferencesContext.tsx";
import { type NavState, SEPARATE_SCREENS } from "./logbookTypes.ts";
import "./logbook.css";

const localToday = () => toDateInputValue(new Date().toISOString());

/** Today's readiness; null when it can't be had soon (offline, slow), so it never holds up the start of a session. */
function readinessToday(): Promise<GetSessionReadinessOutput | null> {
    return Promise.race([
        getSessionReadiness(localToday()).catch(() => null),
        new Promise<null>(resolve => setTimeout(() => resolve(null), 2500)),
    ]);
}

const LogbookPage = () => {
    const location = useLocation();
    const navigate = useNavigate();
    const { showToast } = useToast();
    // Render straight from the in-memory cache when it's warm (prefetched or visited before).
    const [logs, setLogs] = useState<LoggedWorkout[]>(() => [...(peekLogs() ?? [])].sort(newestFirst));
    const [draft, setDraftState] = useState<LoggedWorkout | null>(loadDraft);
    const [draftFromTemplate, setDraftFromTemplateState] = useState(loadDraftFromTemplate);
    // The session that was just saved and should be asked how hard it was (until answered or skipped).
    const [rpePromptId, setRpePromptId] = useState<string | null>(null);
    const [exercises, setExercises] = useState<Record<string, Exercise>>(
        () => Object.fromEntries((peekExercises() ?? []).map(e => [e.id, e]))
    );
    const [selectedId, setSelectedId] = useState<string | null>(null);
    const [dirtyInfo, setDirtyInfo] = useState<{ save: () => Promise<void>; name: string; date: string } | null>(null);
    const [pendingAction, setPendingAction] = useState<{ type: 'select'; id: string } | { type: 'back' } | null>(null);
    const [dialogSaving, setDialogSaving] = useState(false);
    // Sessions saved on this device that the server doesn't have yet (offline, #74), shown with the saved logs.
    const outboxEntries = useOutboxEntries();
    // Server ids of sessions that synced while this page was open: they show "Synced" until you leave.
    const [syncedIds, setSyncedIds] = useState<ReadonlySet<string>>(new Set());
    const selectedLogRef = useRef<LoggedWorkout | null>(null);
    const handledTemplateStart = useRef<string | null>(null);

    const blocker = useBlocker(() => dirtyInfo !== null);
    const navState = location.state as NavState;

    useEffect(() => {
        setSelectedId(navState?.selectedLogId ?? null);
        if (navState?.openStart) setStartOpen(true);
    }, [location.key]); // eslint-disable-line react-hooks/exhaustive-deps

    const [loading, setLoading] = useState(() => peekLogs() === undefined);
    const [startOpen, setStartOpen] = useState(() => !!navState?.openStart);
    const [newlyCreatedId, setNewlyCreatedId] = useState<string | null>(null);
    const [userGear, setUserGear] = useState<string[]>(() => peekMe()?.gear ?? []);
    const [exportOpen, setExportOpen] = useState(false);

    useEffect(() => {
        getLogs().then(fetchedLogs => {
            setLogs([...fetchedLogs].sort(newestFirst));
            setLoading(false);
        }).catch(() => setLoading(false));
        searchExercises().then(exs => {
            setExercises(Object.fromEntries(exs.map(e => [e.id, e])));
        });
        getMe().then(u => setUserGear(u.gear ?? [])).catch(() => null);
    }, []);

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
        setSelectedId(current => current === entry.clientId ? serverId : current);
    }), [entryLog]);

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
     * Opens a log (or the draft). On a phone the list and the log are separate screens, so opening one adds a history
     * entry: the back gesture then returns to the list instead of leaving the logbook. Switching from one open log to
     * another replaces that entry, so one back always lands on the list. Wider screens show both side by side.
     */
    const showLog = useCallback((id: string) => {
        if (matchMedia(SEPARATE_SCREENS).matches) {
            navigate(location.pathname, { state: { selectedLogId: id, fromList: true }, replace: selectedId !== null });
        } else {
            setSelectedId(id);
        }
    }, [navigate, location.pathname, selectedId]);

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

    const handleSave = (id: string, name: string, loggedAt: string, note: string | null, exercises: LoggedExercise[]) => {
        setLogs(prev => prev.map(l => l.id === id ? { ...l, name, loggedAt, note, exercises } : l).sort(newestFirst));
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
                message: `Previous draft “${previous.name || "Untitled"}” discarded`,
                actionLabel: "Undo",
                onAction: () => { setDraft(previous); setDraftFromTemplate(previousFromTemplate); setSelectedId(DRAFT_ID); },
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
                        done(await readinessToday() ?? readiness);
                    },
                    skip: () => done(readiness),
                });
            });
        });
    }, [scienceOn, suggestionsOn, checkInPrompt, allLogs]);

    const handleStartFromTemplate = useCallback((template: WorkoutTemplate) => begin(true, advice => {
        const now = new Date();
        const kg = bodyWeight(now.toISOString());
        const suggest = suggestionsOn ? buildSuggester(allLogs, advice, now, id => {
            const share = exercises[id]?.bodyweightShare;
            return share && kg != null ? share * kg : null;
        }) : undefined;
        startDraft(createDraft(template.name, templateToExercises(template, previousSets, suggest, !!advice?.extraRir), advice), true);
    }), [begin, suggestionsOn, bodyWeight, exercises, allLogs, previousSets, startDraft]);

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
        const ask = shouldPrompt(rpeFrequency, draftFromTemplate);
        setDraft(null);
        if (outcome === "queued") {
            // Only on this device for now: the outbox shows it in the list. Rating it needs the server, so no prompt.
            setRpePromptId(null);
            showLog(saved.id);
            showToast({ message: `“${saved.name}” saved on this device. It syncs when you're back online.` });
            return;
        }
        setRpePromptId(ask ? saved.id : null);
        // The outbox may have listed it already, when it synced.
        setLogs(prev => [saved, ...prev.filter(l => l.id !== saved.id)].sort(newestFirst));
        showLog(saved.id);
        showToast({ message: `“${saved.name}” saved to your logbook` });
    }

    // "Log workout" on a template page lands here with the template id.
    useEffect(() => {
        const templateId = navState?.startTemplateId;
        if (!templateId || loading || handledTemplateStart.current === location.key) return;
        handledTemplateStart.current = location.key;
        getTemplates().then(async ts => {
            const template = ts.find(t => t.id === templateId);
            if (template) await handleStartFromTemplate(template);
            navigate(location.pathname, { replace: true, state: { selectedLogId: template ? DRAFT_ID : undefined } });
        });
    }, [loading, location.key]); // eslint-disable-line react-hooks/exhaustive-deps

    // ── Delete with undo ──────────────────────────────────────────────────────

    async function handleDelete(id: string) {
        if (isDraftId(id)) {
            const discarded = draft;
            const discardedFromTemplate = draftFromTemplate;
            setDraft(null);
            setSelectedId(null);
            if (discarded) {
                showToast({
                    message: "Draft discarded",
                    actionLabel: "Undo",
                    onAction: () => { setDraft(discarded); setDraftFromTemplate(discardedFromTemplate); setSelectedId(DRAFT_ID); },
                });
            }
            return;
        }

        if (outboxEntries.some(e => e.clientId === id)) {
            await logOutbox.discard(id);
            if (selectedId === id) setSelectedId(null);
            showToast({ message: "Unsynced log discarded" });
            return;
        }

        const removed = logs.find(l => l.id === id);
        if (!removed) return;
        setLogs(prev => prev.filter(l => l.id !== id));
        if (selectedId === id) setSelectedId(null);
        try {
            await deleteLog(id);
        } catch {
            setLogs(prev => [removed, ...prev].sort(newestFirst));
            showToast({ message: "Couldn't delete that log — it's back in your list." });
            return;
        }
        showToast({
            message: `“${removed.name}” deleted`,
            actionLabel: "Undo",
            onAction: async () => {
                // The server copy is gone, so undo re-creates it with the same content.
                const newId = await createLog(removed.name, removed.exercises, removed.note, removed.loggedAt, removed.sessionRpe);
                const restored = { ...removed, id: newId };
                setLogs(prev => [restored, ...prev].sort(newestFirst));
                setSelectedId(newId);
            },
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
        await createTemplate(name || "Untitled template", templateExercises);
        navigate("/templates");
    }

    // ── Unsaved-changes guard ─────────────────────────────────────────────────

    const handleDirtyChange = useCallback((isDirty: boolean, save: () => Promise<void>) => {
        if (isDirty) {
            const log = selectedLogRef.current;
            setDirtyInfo({
                save,
                name: log?.name ?? "",
                date: log ? new Date(log.loggedAt).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }) : "",
            });
        } else {
            setDirtyInfo(null);
        }
    }, []);

    // Stable between edits so the memoised sidebar doesn't re-render all its cards.
    const handleSelect = useCallback((id: string) => {
        if (dirtyInfo && id !== selectedId) {
            setPendingAction({ type: 'select', id });
        } else {
            showLog(id);
        }
    }, [dirtyInfo, selectedId, showLog]);

    function handleBack() {
        // Opened from the list on a phone: step back through history like the back gesture does. The unsaved-changes
        // guard (useBlocker) still asks first.
        if (navState?.fromList) {
            navigate(-1);
            return;
        }
        if (dirtyInfo) {
            setPendingAction({ type: 'back' });
        } else {
            setSelectedId(null);
        }
    }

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
        setDirtyInfo(null);
        proceed();
    }

    function handleDialogCancel() {
        if (blocker.state === "blocked") blocker.reset();
        setPendingAction(null);
    }

    function proceed() {
        if (blocker.state === "blocked") blocker.proceed();
        if (pendingAction?.type === 'select') setSelectedId(pendingAction.id);
        if (pendingAction?.type === 'back') setSelectedId(null);
        setPendingAction(null);
        setDirtyInfo(null);
    }

    const showDialog = pendingAction !== null || blocker.state === "blocked";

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
                title="Logbook"
                action={
                    <div className="header-action-group">
                        <button
                            type="button"
                            className="header-icon-btn"
                            aria-label="Export logs"
                            title="Export logs"
                            onClick={() => setExportOpen(true)}
                        >
                            <Upload size={15} />
                        </button>
                        <button
                            type="button"
                            className="header-icon-btn"
                            aria-label="Import logs"
                            title="Import logs"
                            onClick={() => navigate("/import")}
                        >
                            <Download size={15} />
                        </button>
                        <Button text="Log workout" style="green hide-on-phone" icon={<Plus size={14} />} onClick={() => setStartOpen(true)} />
                    </div>
                }
                shortcuts={[
                    { keys: "Ctrl+K", label: "New log" },
                    { keys: "Ctrl+E", label: "Add exercise" },
                    { keys: "Ctrl+S", label: "Save" },
                    { keys: "Ctrl+↵", label: "Add set to focused exercise" },
                ]}
            />
            <div className={`panel-body${selectedId ? " has-selection" : ""}`}>
                <LogSideBar
                    logs={allLogs}
                    draft={draft}
                    selectedId={selectedId}
                    syncStates={syncStates}
                    loading={loading}
                    onSelect={handleSelect}
                />
                <div className="panel-detail">
                    <button className="panel-back-btn" onClick={handleBack}>
                        <ChevronLeft size={16} /> Logbook
                    </button>
                    {selectedLog ? (
                        <LogDetail
                            key={isDraftId(selectedLog.id) ? newlyCreatedId ?? DRAFT_ID : selectedLog.id}
                            log={selectedLog}
                            exercises={exercises}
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
                            history={allLogs}
                            promptSessionRpe={selectedLog.id === rpePromptId}
                            onSessionRpePromptDone={() => setRpePromptId(null)}
                            onSessionRpeChange={handleSessionRpeChange}
                        />
                    ) : selectedId && loading ? (
                        <DetailSkeleton />
                    ) : (
                        <div className="panel-empty">
                            <p>Select a log, or start a new one.</p>
                            <Button text="Log workout" style="green" icon={<Plus size={14} />} onClick={() => setStartOpen(true)} />
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
};

export default LogbookPage;
