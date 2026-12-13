import { useEffect, useMemo, useState, useCallback, useRef } from "react";
import { useLocation, useBlocker, useNavigate } from "react-router-dom";
import "../../assets/css/templates-shared.css";
import { getTemplates, getTemplate, createTemplate, deleteTemplate, peekTemplates } from "./api.ts";
import { TEMPLATE_DRAFT_ID, clearTemplateDraft, isTemplateDraft, loadTemplateDraft, newTemplateDraft, saveTemplateDraft } from "./drafts.ts";
import type { WorkoutTemplate, TemplateExercise } from "./api.ts";
import { searchExercises, peekExercises } from "../exercises/api.ts";
import { getMe, peekMe } from "../auth/api.ts";
import type { Exercise } from "../exercises/api.ts";
import TemplateSideBar from "./components/TemplateSideBar.tsx";
import TemplateDetail from "./components/TemplateDetail.tsx";
import HeaderAddButton from "../../components/general/HeaderAddButton.tsx";
import HeaderComponent from "../../components/general/HeaderComponent.tsx";
import UnsavedChangesDialog from "../../components/general/UnsavedChangesDialog.tsx";
import { CalendarRange, ChevronLeft, Download, FileInput, Upload } from "lucide-react";
import Button from "../../components/ui/Button.tsx";
import { useFeature } from "../../context/PreferencesContext.tsx";
import Menu from "../../components/ui/Menu.tsx";
import { buildTemplatesJson, templatesFilename, downloadBlob } from "../export/exportData.ts";
import AddExerciseButton from "./components/AddExerciseButton.tsx";
import AddExerciseDialog from "./components/AddExerciseDialog.tsx";
import ImportTemplateDialog from "./components/ImportTemplateDialog.tsx";
import { importSharedTemplate, readShareFile, shareTemplate, type ImportSharedTemplateResponse, type SharedTemplateBody } from "./share.ts";
import { useShortcut } from "../../hooks/useShortcut.ts";
import { useToast } from "../../context/ToastContext.tsx";
import "./templates.css";

const TemplatePage = () => {
    const location = useLocation();
    const navigate = useNavigate();
    const { showToast } = useToast();
    const programsOn = useFeature("programs");
    const [templates, setTemplates] = useState<WorkoutTemplate[]>(() => peekTemplates() ?? []);
    const [draft, setDraft] = useState<WorkoutTemplate | null>(loadTemplateDraft);
    const listed = useMemo(() => (draft ? [{ ...draft, name: draft.name.trim() || "Untitled template" }, ...templates] : templates), [draft, templates]);
    const [exercises, setExercises] = useState<Record<string, Exercise>>(
        () => Object.fromEntries((peekExercises() ?? []).map(e => [e.id, e]))
    );
    const [selectedId, setSelectedId] = useState<string | null>(null);
    const [dirtyInfo, setDirtyInfo] = useState<{ save: () => Promise<void>; name: string } | null>(null);
    const [pendingAction, setPendingAction] = useState<{ type: 'select'; id: string } | { type: 'back' } | null>(null);
    const [dialogSaving, setDialogSaving] = useState(false);
    const selectedTemplateRef = useRef<typeof selectedTemplate>(null);

    const blocker = useBlocker(() => dirtyInfo !== null);

    useEffect(() => { setSelectedId(null); }, [location.key]);
    const [loading, setLoading] = useState(() => peekTemplates() === undefined);
    const [addExerciseOpen, setAddExerciseOpen] = useState(false);
    const [pendingExerciseId, setPendingExerciseId] = useState<string | null>(null);
    const [newlyCreatedId, setNewlyCreatedId] = useState<string | null>(null);
    const [userGear, setUserGear] = useState<string[]>(() => peekMe()?.gear ?? []);

    useEffect(() => {
        getTemplates().then(tpls => {
            setTemplates(tpls);
            setLoading(false);
        });
        searchExercises().then(exs => {
            setExercises(Object.fromEntries(exs.map(e => [e.id, e])));
        });
        getMe().then(u => setUserGear(u.gear ?? [])).catch(() => null);
    }, []);

    function exportTemplates(list: WorkoutTemplate[]) {
        downloadBlob(buildTemplatesJson(list, exercises), templatesFilename(list));
        showToast({ message: list.length === 1 ? `Exported “${list[0]!.name}”` : `Exported ${list.length} templates` });
    }

    async function share(template: WorkoutTemplate) {
        try {
            const result = await shareTemplate(template, exercises);
            if (result === "downloaded") showToast({ message: `Saved “${template.name}” as a file to send` });
        } catch (e) {
            showToast({ message: (e as Error).message });
        }
    }

    const fileRef = useRef<HTMLInputElement>(null);
    const [shared, setShared] = useState<{ body: SharedTemplateBody | null; preview: ImportSharedTemplateResponse | null; error: string | null } | null>(null);
    const [importing, setImporting] = useState(false);

    async function previewImport(file: File) {
        try {
            const body = await readShareFile(file);
            setShared({ body, preview: await importSharedTemplate(body, true), error: null });
        } catch (e) {
            setShared({ body: null, preview: null, error: (e as Error).message });
        }
    }

    async function confirmImport() {
        if (!shared?.body) return;
        setImporting(true);
        try {
            const { workoutTemplateId, name } = await importSharedTemplate(shared.body, false);
            const [tpls, exs] = await Promise.all([getTemplates(), searchExercises()]);
            setTemplates(tpls);
            setExercises(Object.fromEntries(exs.map(e => [e.id, e])));
            setShared(null);
            handleSelect(workoutTemplateId!);
            showToast({ message: `Imported “${name}”` });
        } catch (e) {
            setShared({ body: null, preview: null, error: (e as Error).message });
        } finally {
            setImporting(false);
        }
    }

    const exerciseList = useMemo(() => Object.values(exercises), [exercises]);
    const selectedTemplate = useMemo(
        () => (isTemplateDraft(selectedId) ? draft : templates.find(t => t.id === selectedId) ?? null),
        [templates, selectedId, draft],
    );
    selectedTemplateRef.current = selectedTemplate;

    const handleSave = (id: string, name: string, exercises: TemplateExercise[]) => {
        setTemplates(prev => prev.map(t => t.id === id ? { ...t, name, exercises } : t));
    };

    // New templates start as a draft on this device (nothing on the server until Save), with the library open.
    const handleNewTemplate = () => {
        const next = draft ?? newTemplateDraft();
        if (!draft) { setDraft(next); saveTemplateDraft(next); }
        setSelectedId(TEMPLATE_DRAFT_ID);
        setNewlyCreatedId(TEMPLATE_DRAFT_ID);
        if (next.exercises.length === 0) setAddExerciseOpen(true);
    };

    async function handleDraftSaved(id: string) {
        clearTemplateDraft();
        setDraft(null);
        const saved = await getTemplate(id);
        setTemplates(prev => [saved, ...prev]);
        setNewlyCreatedId(null);
        setSelectedId(id);
        showToast({ message: `Saved “${saved.name}”` });
    }

    const handleDelete = async (id: string) => {
        if (isTemplateDraft(id)) {
            clearTemplateDraft();
            setDraft(null);
            setSelectedId(null);
            return;
        }
        const removed = templates.find(t => t.id === id);
        if (!removed) return;
        setTemplates(prev => prev.filter(t => t.id !== id));
        if (selectedId === id) setSelectedId(null);
        try {
            await deleteTemplate(id);
        } catch {
            setTemplates(await getTemplates());
            showToast({ message: "Couldn't delete that template — it's back in your list." });
            return;
        }
        showToast({
            message: `“${removed.name}” deleted`,
            actionLabel: "Undo",
            onAction: async () => {
                const newId = await createTemplate(removed.name, removed.exercises);
                setTemplates(prev => [{ ...removed, id: newId }, ...prev]);
                setSelectedId(newId);
            },
        });
    };

    const handleLogWorkout = (templateId: string) => {
        navigate("/logbook", { state: { startTemplateId: templateId } });
    };

    const handleDirtyChange = useCallback((isDirty: boolean, save: () => Promise<void>) => {
        if (isDirty) {
            setDirtyInfo({ save, name: selectedTemplateRef.current?.name ?? "" });
        } else {
            setDirtyInfo(null);
        }
    }, []);

    function handleSelect(id: string) {
        if (dirtyInfo && id !== selectedId) {
            setPendingAction({ type: 'select', id });
        } else {
            setSelectedId(id);
        }
    }

    function handleBack() {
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

    useShortcut("k", handleNewTemplate, true);
    useShortcut("e", () => { if (selectedId && !addExerciseOpen) setAddExerciseOpen(true); }, true);

    return (
        <div className="panel-page templates-page">
            {showDialog && dirtyInfo && (
                <UnsavedChangesDialog
                    name={dirtyInfo.name}
                    saving={dialogSaving}
                    onSave={handleDialogSave}
                    onDiscard={handleDialogDiscard}
                    onCancel={handleDialogCancel}
                />
            )}
            <HeaderComponent
                title="Templates"
                action={
                    <div className="header-action-group">
                        {programsOn && <Button variant="ghost" to="/programs" icon={<CalendarRange size={16} aria-hidden />}>Programs</Button>}
                        <Menu label="Template actions" actions={[
                            { label: "Import template", icon: <FileInput size={16} />, onSelect: () => fileRef.current?.click() },
                            { label: "Import from a backup", icon: <Download size={16} />, onSelect: () => navigate("/import") },
                            { label: "Export all templates", icon: <Upload size={16} />, disabled: templates.length === 0, onSelect: () => exportTemplates(templates) },
                        ]} />
                        <HeaderAddButton label="New template" onClick={handleNewTemplate} />
                    </div>
                }
                shortcuts={[
                    { keys: "Ctrl+K", label: "New template" },
                    { keys: "Ctrl+E", label: "Add exercise" },
                    { keys: "Ctrl+S", label: "Save" },
                    { keys: "Ctrl+↵", label: "Add set to focused exercise" },
                ]}
            />
            <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={e => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) void previewImport(file);
            }} />
            {shared && (
                <ImportTemplateDialog preview={shared.preview} error={shared.error} busy={importing}
                    onConfirm={confirmImport} onClose={() => setShared(null)} />
            )}
            {addExerciseOpen && (
                <AddExerciseDialog
                    exercises={exerciseList}
                    onSelect={e => {
                        setPendingExerciseId(e.id);
                        setAddExerciseOpen(false);
                    }}
                    onSaved={e => setExercises(prev => ({ ...prev, [e.id]: e }))}
                    onClose={() => setAddExerciseOpen(false)}
                />
            )}
            <div className={`panel-body${selectedId ? " has-selection" : ""}`}>
                <TemplateSideBar
                    templates={listed}
                    selectedId={selectedId}
                    loading={loading}
                    onSelect={handleSelect}
                />
                <div className="panel-detail">
                    <button className="panel-back-btn" onClick={handleBack}>
                        <ChevronLeft size={16} /> Templates
                    </button>
                    {selectedTemplate ? (<> <TemplateDetail key={selectedTemplate.id} template={selectedTemplate} exercises={exercises} onDelete={handleDelete} onSave={handleSave} pendingExerciseId={pendingExerciseId} onExerciseAdded={() => setPendingExerciseId(null)} onDirtyChange={handleDirtyChange} onLogWorkout={handleLogWorkout} onExport={t => exportTemplates([t])} onShare={share} userGear={userGear} autoFocusTitle={selectedTemplate.id === newlyCreatedId} onExerciseCreated={e => setExercises(prev => ({ ...prev, [e.id]: e }))} isDraft={isTemplateDraft(selectedTemplate.id)} onDraftChange={d => { setDraft(d); saveTemplateDraft(d); }} onDraftSaved={id => void handleDraftSaved(id)} /> <AddExerciseButton onClick={() => setAddExerciseOpen(true)} /> </>)
                        : (
                            <div className="panel-empty">
                                <p>Select a template to see details</p>
                            </div>
                        )
                    }
                </div>
            </div>
        </div>
    );
};

export default TemplatePage;
