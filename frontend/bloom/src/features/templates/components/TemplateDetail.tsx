import { useState, useEffect, useRef } from "react";
import { DndContext, closestCenter, DragOverlay } from "@dnd-kit/core";
import { SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import type { WorkoutTemplate } from "../api.ts";
import TemplateWeightsButton from "./TemplateWeightsButton.tsx";
import { usePreferences } from "../../../context/PreferencesContext.tsx";
import "../../programs/programs.css";
import { createTemplate, updateTemplate } from "../api.ts";
import type { TemplateExercise, PlannedSet, LoadStyle } from "../api.ts";
import type { Exercise } from "../../exercises/api.ts";
import ExerciseDragChip from "./ExerciseDragChip.tsx";
import { useExerciseDnd } from "../hooks/useExerciseDnd.ts";
import { useShortcut } from "../../../hooks/useShortcut.ts";
import { groupFlags, linkWithNext, normalizeGroups, unlinkAfter } from "../../../utils/exerciseGroups.ts";
import TemplateExerciseCard from "./TemplateExerciseCard.tsx";
import SwapExerciseDialog from "./SwapExerciseDialog.tsx";
import { useInjuryFlags } from "../../injuries/useInjuryFlags.ts";
import { useToast } from "../../../context/ToastContext.tsx";
import Button from "../../../components/ui/Button.tsx";
import { Save, Trash2, Play, Upload, Rows3, Pencil, Share2 } from "../../../components/icons/index.tsx";
import TitleInput from "../../../components/ui/TitleInput.tsx";
import Menu, { type MenuAction } from "../../../components/ui/Menu.tsx";
import LogReadView from "../../logbook/components/LogReadView.tsx";
import { useBelow } from "../../../hooks/useBelow.ts";
import { useMountEffect } from "../../../hooks/useMountEffect.ts";
import {t} from "../../../i18n/index.ts";

interface TemplateDetailProps {
    template: WorkoutTemplate;
    exercises: Record<string, Exercise>;
    onDelete: (id: string) => void;
    onSave: (id: string, name: string, exercises: TemplateExercise[]) => void;
    pendingExerciseId?: string | null;
    onExerciseAdded?: () => void;
    onDirtyChange?: (isDirty: boolean, save: () => Promise<void>) => void;
    /** Start a logbook draft from this template. */
    onLogWorkout?: (templateId: string) => void;
    onExport?: (template: WorkoutTemplate) => void;
    onShare?: (template: WorkoutTemplate) => void;
    userGear?: string[];
    autoFocusTitle?: boolean;
    onExerciseCreated?: (exercise: Exercise) => void;
    /** A new template not saved yet: kept on this device (`onDraftChange`), created on the server by Save. */
    isDraft?: boolean;
    onDraftChange?: (draft: WorkoutTemplate) => void;
    /** The draft was saved as a real template with this id. */
    onDraftSaved?: (id: string, name: string, exercises: TemplateExercise[]) => void;
}

const COMPACT_KEY = "bloom.templates.compact";

/** A planned exercise in the shape the compact view reads: no weights, nothing recorded. */
const asRead = (ex: TemplateExercise) => ({
    ...ex,
    gpxData: null,
    sets: ex.sets.map(s => ({ ...s, rir: s.rir ?? null, weight: null, weightUnit: null })),
});

function TemplateDetail({ template, exercises, onDelete, onSave, pendingExerciseId, onExerciseAdded, onDirtyChange, onLogWorkout, onExport, onShare, userGear, autoFocusTitle, onExerciseCreated, isDraft = false, onDraftChange, onDraftSaved }: TemplateDetailProps) {
    const [templateExercises, setTemplateExercises] = useState<TemplateExercise[]>(() =>
        [...template.exercises].sort((a, b) => a.order - b.order)
    );
    const { preferences } = usePreferences();
    const [name, setName] = useState(template.name);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [lastAddedId, setLastAddedId] = useState<string | null>(null);
    const [swapId, setSwapId] = useState<string | null>(null);
    const { showToast } = useToast();
    const phone = useBelow("md");
    const [showSticky, setShowSticky] = useState(false);
    const [panelTop, setPanelTop] = useState(0);
    const actionsRef = useRef<HTMLDivElement>(null);
    const titleInputRef = useRef<HTMLTextAreaElement>(null);
    // A per-device display choice, like the logbook's compact view.
    const [compact, setCompact] = useState(() => {
        try { return localStorage.getItem(COMPACT_KEY) === "1"; } catch { return false; }
    });
    function showCompact(on: boolean) {
        setCompact(on);
        try { localStorage.setItem(COMPACT_KEY, on ? "1" : "0"); } catch { /* private mode: just don't remember */ }
    }


    useMountEffect(() => {
        if (!autoFocusTitle) return;
        titleInputRef.current?.focus();
        titleInputRef.current?.select();
    });

    const { activeExercise, isDragging, onDragStart, onDragEnd, onDragCancel, dndProps, overlayModifiers } = useExerciseDnd(
        templateExercises,
        reordered => setTemplateExercises(normalizeGroups(reordered))
    );

    useEffect(() => {
        if (!pendingExerciseId) return;
        const type = exercises[pendingExerciseId]?.type ?? "Strength";
        const defaultSet: PlannedSet = type === "Cardio"
            ? { type: "Cardio", order: 1, reps: null, duration: "00:30:00", distance: 5, distanceUnit: "km" }
            : { type,           order: 1, reps: 10,   duration: null,       distance: null, distanceUnit: null };
        setTemplateExercises(prev => [
            ...prev,
            { exerciseId: pendingExerciseId, order: prev.length + 1, note: null, gear: [], sets: [defaultSet] },
        ]);
        setLastAddedId(pendingExerciseId);
        onExerciseAdded?.();
        // Reacts only to a newly picked exercise; the catalogue and callback are read at that moment.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [pendingExerciseId]);

    function handleDeleteExercise(exerciseId: string) {
        setTemplateExercises(prev =>
            normalizeGroups(prev.filter(ex => ex.exerciseId !== exerciseId).map((ex, i) => ({ ...ex, order: i + 1 })))
        );
    }

    function handleSwap(replacement: Exercise) {
        const before = templateExercises;
        // Same place, superset and targets; the note and gear belonged to the old one.
        setTemplateExercises(before.map(ex => ex.exerciseId === swapId ? { ...ex, exerciseId: replacement.id, note: null, gear: [] } : ex));
        setSwapId(null);
        setLastAddedId(null);
        showToast({ message: t("Swapped for {name}", { name: replacement.name }), actionLabel: t("Undo"), onAction: () => setTemplateExercises(before) });
    }

    function handleLinkNext(exerciseId: string) {
        setTemplateExercises(prev => linkWithNext(prev, prev.findIndex(ex => ex.exerciseId === exerciseId)));
    }

    function handleUnlink(exerciseId: string) {
        setTemplateExercises(prev => unlinkAfter(prev, prev.findIndex(ex => ex.exerciseId === exerciseId)));
    }

    function handleNoteChange(exerciseId: string, note: string) {
        setTemplateExercises(prev =>
            prev.map(ex => ex.exerciseId === exerciseId ? { ...ex, note } : ex)
        );
    }

    function handleGearChange(exerciseId: string, gear: string[]) {
        setTemplateExercises(prev =>
            prev.map(ex => ex.exerciseId === exerciseId ? { ...ex, gear } : ex)
        );
    }

    function handleLoadChange(exerciseId: string, loadStyle: LoadStyle | null, backOffPercent: number | null) {
        setTemplateExercises(prev =>
            prev.map(ex => ex.exerciseId === exerciseId ? { ...ex, loadStyle, backOffPercent } : ex)
        );
    }

    function handleSetsChange(exerciseId: string, sets: PlannedSet[]) {
        setTemplateExercises(prev =>
            prev.map(ex => ex.exerciseId === exerciseId ? { ...ex, sets } : ex)
        );
    }

    // Canonical shape so optional fields compare equal to the server's explicit null / [] values.
    const normalize = (exs: TemplateExercise[]) =>
        [...exs].sort((a, b) => a.order - b.order).map(ex => ({
            exerciseId: ex.exerciseId,
            order: ex.order,
            note: ex.note?.trim() ? ex.note : null,
            gear: ex.gear ?? [],
            group: ex.group ? { letter: ex.group.letter, position: ex.group.position } : null,
            loadStyle: ex.loadStyle ?? null,
            backOffPercent: ex.backOffPercent ?? null,
            sets: [...ex.sets].sort((a, b) => a.order - b.order).map(s => ({
                type: s.type, order: s.order, reps: s.reps ?? null, duration: s.duration ?? null,
                distance: s.distance ?? null, distanceUnit: s.distanceUnit ?? null, rir: s.rir ?? null, marker: s.marker ?? null,
            })),
        }));

    // A draft is kept on every edit, so it is never "unsaved"; it can be saved once it has a name or an exercise.
    const edited = name !== template.name ||
        JSON.stringify(normalize(templateExercises)) !== JSON.stringify(normalize(template.exercises));
    const hasChanges = !isDraft && edited;
    const canSave = isDraft ? templateExercises.length > 0 || name.trim() !== "" : hasChanges;
    useEffect(() => {
        if (isDraft) onDraftChange?.({ ...template, name, exercises: templateExercises });
    }, [isDraft, name, templateExercises]); // eslint-disable-line react-hooks/exhaustive-deps

    const handleSaveRef = useRef(handleSave);
    handleSaveRef.current = handleSave;
    useEffect(() => {
        onDirtyChange?.(hasChanges, () => handleSaveRef.current());
    }, [hasChanges]); // eslint-disable-line react-hooks/exhaustive-deps

    useEffect(() => {
        const el = actionsRef.current;
        if (!el) return;
        const panel = el.closest('.panel-detail') as HTMLElement | null;
        // Never below 0: a panel that starts at the top of the screen would make "--1px", which throws.
        const top = Math.max(0, Math.round(panel?.getBoundingClientRect().top ?? 0) - 1);
        setPanelTop(top);
        const observer = new IntersectionObserver(
            ([entry]) => setShowSticky(!entry.isIntersecting),
            { rootMargin: `-${top}px 0px 0px 0px`, threshold: 0 }
        );
        observer.observe(el);
        return () => observer.disconnect();
    }, []);

    useShortcut("s", handleSave, true);
    useShortcut("Enter", () => {
        const focused = document.activeElement;
        if (focused?.tagName === "TEXTAREA") return;
        const card = focused?.closest("[data-exercise-id]");
        const id = card?.getAttribute("data-exercise-id") ?? templateExercises.at(-1)?.exerciseId;
        if (!id) return;
        const btn = document.querySelector<HTMLButtonElement>(`[data-exercise-id="${id}"] .exercise-footer button`);
        btn?.click();
    }, true);

    async function handleSave() {
        setSaving(true);
        setError(null);
        try {
            const cleaned = templateExercises.map(ex => ({ ...ex, note: ex.note?.trim() ? ex.note.trim() : null }));
            const finalName = name.trim() || t("Untitled template");
            if (isDraft) {
                const id = await createTemplate(finalName, cleaned);
                onDraftSaved?.(id, finalName, cleaned);
                return;
            }
            await updateTemplate(template.id, name, cleaned);
            setTemplateExercises(cleaned);
            onSave(template.id, name, cleaned);
        } catch (e) {
            setError(e instanceof Error ? e.message : t("Failed to save template"));
        } finally {
            setSaving(false);
        }
    }

    const injuryFlags = useInjuryFlags(templateExercises.map(ex => ex.exerciseId));

    // Today's weights per set, for those who want them on the template itself (off by default).
    const weightsOn = preferences.modules.trainingScience && preferences.feedback.adjustedWeightSuggestions && preferences.feedback.templateWeightSuggestions;
    const draftBadge = isDraft && <span className="draft-badge" title={t("Kept on this device until you save")}><Pencil size={16} aria-hidden />{t("Draft")}</span>;
    // Beside the title's options where there is room, first on the page on a phone.
    const start = !isDraft && (<>
        {weightsOn && !hasChanges && templateExercises.length > 0 && <TemplateWeightsButton templateId={template.id} name={name || template.name} />}
        {onLogWorkout && (
            <Button variant="primary" icon={<Play aria-hidden />} disabled={templateExercises.length === 0} onClick={() => onLogWorkout(template.id)}>{t("Log workout")}</Button>
        )}
    </>);

    return (
        <div className="detail-view template-detail-view">
            {error && <div className="error-banner">{error}</div>}
            {showSticky && canSave && (
                <div className="sticky-save-bar" style={{ top: panelTop }}>
                    <Button variant="primary" icon={<Save size={14} />} disabled={saving} onClick={handleSave}>{t("Save")}</Button>
                </div>
            )}
            <div className="detail-header">
                <TitleInput ref={titleInputRef} aria-label={t("Template name")} placeholder={t("Name this template")} value={name} onChange={setName} />
                <div className="actions-row template-actions" ref={actionsRef}>
                    {compact
                        ? <Button icon={<Pencil aria-hidden />} onClick={() => showCompact(false)}>{t("Edit")}</Button>
                        : <Button variant="ghost" iconOnly label={t("Compact view")} icon={<Rows3 aria-hidden />} onClick={() => showCompact(true)} />}
                    {!phone && draftBadge}
                    {(hasChanges || isDraft) && <Button variant={isDraft ? "primary" : "secondary"} icon={<Save aria-hidden />} busy={saving} disabled={!canSave} onClick={handleSave}>{t("Save")}</Button>}
                    {!phone && start}
                    <Menu actions={[
                        ...(onShare && !isDraft ? [{ label: t("Share"), icon: <Share2 size={16} />, onSelect: () => onShare(template) } satisfies MenuAction] : []),
                        ...(onExport && !isDraft ? [{ label: t("Export this template"), icon: <Upload size={16} />, onSelect: () => onExport(template) } satisfies MenuAction] : []),
                        { label: isDraft ? t("Discard draft") : t("Delete template"), icon: <Trash2 size={16} />, danger: true, onSelect: () => onDelete(template.id) },
                    ]} />
                </div>
            </div>
            {phone && (start || draftBadge) && <div className="template-start">{draftBadge}{start}</div>}

            {swapId && exercises[swapId] && (
                <SwapExerciseDialog
                    current={exercises[swapId]}
                    exercises={Object.values(exercises)}
                    present={templateExercises.map(ex => ex.exerciseId)}
                    onSelect={handleSwap}
                    onSaved={onExerciseCreated}
                    onClose={() => setSwapId(null)}
                />
            )}


            {compact ? (
                <LogReadView exercises={templateExercises.map(asRead)} exerciseInfo={exercises} onEditExercise={() => showCompact(false)} injuries={injuryFlags} />
            ) : (
            <DndContext collisionDetection={closestCenter} onDragStart={onDragStart} onDragEnd={onDragEnd} onDragCancel={onDragCancel} {...dndProps}>
                <div className={`exercise-list${isDragging ? " is-dragging" : ""}`}>
                <SortableContext items={templateExercises.map(ex => ex.exerciseId)} strategy={verticalListSortingStrategy}>
                    {templateExercises.map((exercise, i) => (
                        <TemplateExerciseCard
                            key={`${template.id}-${exercise.exerciseId}`}
                            id={exercise.exerciseId}
                            exercise={exercise}
                            exerciseInfo={exercises[exercise.exerciseId] ?? null}
                            onSetsChange={handleSetsChange}
                            onDelete={handleDeleteExercise}
                            onNoteChange={handleNoteChange}
                            onGearChange={handleGearChange}
                            onLoadChange={handleLoadChange}
                            userGear={userGear}
                            autoFocus={exercise.exerciseId === lastAddedId}
                            groupFlags={groupFlags(templateExercises, i)}
                            onLinkNext={handleLinkNext}
                            onUnlink={handleUnlink}
                            onSwap={setSwapId}
                            injury={injuryFlags.get(exercise.exerciseId)}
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
            )}
        </div>
    );
}

export default TemplateDetail;
