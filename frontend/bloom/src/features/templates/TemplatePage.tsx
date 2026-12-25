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
import { CalendarRange, ChevronLeft, Download, FileInput, Upload } from "../../components/icons/index.tsx";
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
import { useBelow } from "../../hooks/useBelow.ts";
import {t} from "../../i18n/index.ts";

const TemplatePage = () => {
    const location = useLocation();
    const navigate = useNavigate();
    const { showToast } = useToast();
    const programsOn = useFeature("programs");
    const phone = useBelow("md");
    const [templates, setTemplates] = useState<WorkoutTemplate[]>(() => peekTemplates() ?? []);
    const [draft, setDraft] = useState<WorkoutTemplate | null>(loadTemplateDraft);
    const listed = useMemo(() => (draft ? [{ ...draft, name: draft.name.trim() || t("Untitled template") }, ...templates] : templates), [draft, templates]);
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

    const [failed, setFailed] = useState(false);
    const loadTemplates = useCallback(() => {
        setFailed(false);
        getTemplates().then(setTemplates).catch(() => setFailed(true)).finally(() => setLoading(false));
        searchExercises().then(exs => {
            setExercises(Object.fromEntries(exs.map(e => [e.id, e])));
        }).catch(() => null);
    }, []);

    useEffect(() => {
        loadTemplates();
        getMe().then(u => setUserGear(u.gear ?? [])).catch(() => null);
    }, [loadTemplates]);

    function exportTemplates(list: WorkoutTemplate[]) {
        downloadBlob(buildTemplatesJson(list, exercises), templatesFilename(list));
        showToast({ message: list.length === 1 ? t("Exported “{name}”", { name: list[0]!.name }) : t("Exported {count} templates", { count: list.length }) });
    }

    async function share(template: WorkoutTemplate) {
        try {
            const result = await shareTemplate(template, exercises);
            if (result === "downloaded") showToast({ message: t("Saved “{name}” as a file to send", { name: template.name }) });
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
            showToast({ message: t("Imported “{name}”", { name }) });
        } catch (e) {
            setShared({ body: null, preview: null, error: (e as Error).message });
        } finally {
            setImporting(false);
        }
    }

    const exerciseList = useMemo(() => Object.values(exercises), [exercises]);
    const selectedTemplate = useMemo(
        () => (isTemplateDraft(selectedId) ? draft : templates.find(entry => entry.id === selectedId) ?? null),
        [templates, selectedId, draft],
    );
    selectedTemplateRef.current = selectedTemplate;

    const handleSave = (id: string, name: string, exercises: TemplateExercise[]) => {
        setTemplates(prev => prev.map(entry => entry.id === id ? { ...entry, name, exercises } : entry));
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
        showToast({ message: t("Saved “{name}”", { name: saved.name }) });
    }

    const handleDelete = async (id: string) => {
        if (isTemplateDraft(id)) {
            clearTemplateDraft();
            setDraft(null);
            setSelectedId(null);
            return;
        }
        const removed = templates.find(entry => entry.id === id);
        if (!removed) return;
        setTemplates(prev => prev.filter(entry => entry.id !== id));
        if (selectedId === id) setSelectedId(null);
        try {
            await deleteTemplate(id);
        } catch {
            setTemplates(await getTemplates());
            showToast({ message: t("Couldn't delete that template — it's back in your list.") });
            return;
        }
        showToast({
            message: t("“{name}” deleted", { name: removed.name }),
            actionLabel: t("Undo"),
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
                title={t("Templates")}
                action={
                    <div className="header-action-group">
                        {programsOn && !phone && <Button variant="ghost" to="/programs" icon={<CalendarRange size={16} aria-hidden />}>{t("Programs")}</Button>}
                        <Menu label={t("Template actions")} actions={[
                            ...(programsOn && phone ? [{ label: t("Programs"), icon: <CalendarRange size={16} />, onSelect: () => navigate("/programs") }] : []),
                            { label: t("Import template"), icon: <FileInput size={16} />, onSelect: () => fileRef.current?.click() },
                            { label: t("Import from a backup"), icon: <Download size={16} />, onSelect: () => navigate("/import") },
                            { label: t("Export all templates"), icon: <Upload size={16} />, disabled: templates.length === 0, onSelect: () => exportTemplates(templates) },
                        ]} />
                        <HeaderAddButton label={t("New template")} onClick={handleNewTemplate} />
                    </div>
                }
                shortcuts={[
                    { keys: "Ctrl+K", label: t("New template") },
                    { keys: "Ctrl+E", label: t("Add exercise") },
                    { keys: "Ctrl+S", label: t("Save") },
                    { keys: "Ctrl+↵", label: t("Add set to focused exercise") },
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
                    exercises={exercises}
                    selectedId={selectedId}
                    loading={loading}
                    failed={failed}
                    onRetry={() => { setLoading(true); loadTemplates(); }}
                    onSelect={handleSelect}
                />
                <div className="panel-detail">
                    <button className="panel-back-btn" onClick={handleBack}>
                        <ChevronLeft size={16} />{" "}<span className="ui-label">{t("Templates")}</span>
                    </button>
                    {selectedTemplate ? (<> <TemplateDetail key={selectedTemplate.id} template={selectedTemplate} exercises={exercises} onDelete={handleDelete} onSave={handleSave} pendingExerciseId={pendingExerciseId} onExerciseAdded={() => setPendingExerciseId(null)} onDirtyChange={handleDirtyChange} onLogWorkout={handleLogWorkout} onExport={entry => exportTemplates([entry])} onShare={share} userGear={userGear} autoFocusTitle={selectedTemplate.id === newlyCreatedId} onExerciseCreated={e => setExercises(prev => ({ ...prev, [e.id]: e }))} isDraft={isTemplateDraft(selectedTemplate.id)} onDraftChange={d => { setDraft(d); saveTemplateDraft(d); }} onDraftSaved={id => void handleDraftSaved(id)} /> <AddExerciseButton onClick={() => setAddExerciseOpen(true)} /> </>)
                        : (
                            <div className="panel-empty">
                                <p>{t("Select a template to see details")}</p>
                            </div>
                        )
                    }
                </div>
            </div>
        </div>
    );
};

export default TemplatePage;
