import { useState, useEffect, useRef } from "react";
import { DndContext, closestCenter, DragOverlay } from "@dnd-kit/core";
import { SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import type { WorkoutTemplate } from "../api.ts";
import { updateTemplate } from "../api.ts";
import type { TemplateExercise, PlannedSet } from "../api.ts";
import type { Exercise } from "../../exercises/api.ts";
import ExerciseDragChip from "./ExerciseDragChip.tsx";
import { useExerciseDnd } from "../hooks/useExerciseDnd.ts";
import { useShortcut } from "../../../hooks/useShortcut.ts";
import { groupFlags, linkWithNext, normalizeGroups, unlinkAfter } from "../../../utils/exerciseGroups.ts";
import TemplateExerciseCard from "./TemplateExerciseCard.tsx";
import Button from "../../../components/general/ButtonComponent.tsx";
import { Save, Trash2, Play, Upload, MoreHorizontal, Rows3, Pencil } from "lucide-react";
import LogReadView from "../../logbook/components/LogReadView.tsx";
import { useMountEffect } from "../../../hooks/useMountEffect.ts";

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
    userGear?: string[];
    autoFocusTitle?: boolean;
}

const COMPACT_KEY = "bloom.templates.compact";

/** A planned exercise in the shape the compact view reads: no weights, nothing recorded. */
const asRead = (ex: TemplateExercise) => ({
    ...ex,
    gpxData: null,
    sets: ex.sets.map(s => ({ ...s, rir: s.rir ?? null, weight: null, weightUnit: null })),
});

function TemplateDetail({ template, exercises, onDelete, onSave, pendingExerciseId, onExerciseAdded, onDirtyChange, onLogWorkout, onExport, userGear, autoFocusTitle }: TemplateDetailProps) {
    const [templateExercises, setTemplateExercises] = useState<TemplateExercise[]>(() =>
        [...template.exercises].sort((a, b) => a.order - b.order)
    );
    const [name, setName] = useState(template.name);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [lastAddedId, setLastAddedId] = useState<string | null>(null);
    const [showSticky, setShowSticky] = useState(false);
    const [panelTop, setPanelTop] = useState(0);
    const actionsRef = useRef<HTMLDivElement>(null);
    const titleInputRef = useRef<HTMLInputElement>(null);
    const [menuOpen, setMenuOpen] = useState(false);
    // A per-device display choice, like the logbook's compact view.
    const [compact, setCompact] = useState(() => {
        try { return localStorage.getItem(COMPACT_KEY) === "1"; } catch { return false; }
    });
    function showCompact(on: boolean) {
        setCompact(on);
        try { localStorage.setItem(COMPACT_KEY, on ? "1" : "0"); } catch { /* private mode: just don't remember */ }
    }
    const menuRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (!menuOpen) return;
        function close(e: MouseEvent | KeyboardEvent) {
            if (e instanceof KeyboardEvent ? e.key === "Escape" : !menuRef.current?.contains(e.target as Node)) setMenuOpen(false);
        }
        document.addEventListener("mousedown", close);
        document.addEventListener("keydown", close);
        return () => {
            document.removeEventListener("mousedown", close);
            document.removeEventListener("keydown", close);
        };
    }, [menuOpen]);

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
            sets: [...ex.sets].sort((a, b) => a.order - b.order).map(s => ({
                type: s.type, order: s.order, reps: s.reps ?? null, duration: s.duration ?? null,
                distance: s.distance ?? null, distanceUnit: s.distanceUnit ?? null, rir: s.rir ?? null,
            })),
        }));

    const hasChanges = name !== template.name ||
        JSON.stringify(normalize(templateExercises)) !== JSON.stringify(normalize(template.exercises));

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
            await updateTemplate(template.id, name, cleaned);
            setTemplateExercises(cleaned);
            onSave(template.id, name, cleaned);
        } catch (e) {
            setError(e instanceof Error ? e.message : "Failed to save template");
        } finally {
            setSaving(false);
        }
    }

    return (
        <div className="detail-view">
            {error && <div className="error-banner">{error}</div>}
            {showSticky && hasChanges && (
                <div className="sticky-save-bar" style={{ top: panelTop }}>
                    <Button text="Save changes" style="green" icon={<Save size={14} />} disabled={saving} onClick={handleSave} />
                </div>
            )}
            <div className="detail-header">
                <input
                    ref={titleInputRef}
                    className="template-title-input"
                    aria-label="Template name"
                    value={name}
                    onChange={e => setName(e.target.value)}
                />
                <div className="actions-row template-actions" ref={actionsRef}>
                    {onLogWorkout && (
                        <Button
                            text="Log workout"
                            style="green"
                            icon={<Play size={14} />}
                            disabled={templateExercises.length === 0}
                            onClick={() => onLogWorkout(template.id)}
                        />
                    )}
                    <Button text="Save changes" iconOnly style="white" icon={<Save size={14} />} disabled={!hasChanges || saving} onClick={handleSave} />
                    {compact ? (
                        <Button text="Edit" style="grey" icon={<Pencil size={14} />} onClick={() => showCompact(false)} />
                    ) : (
                        <button
                            type="button"
                            className="icon-btn"
                            aria-label="Compact view"
                            title="Compact view: read-only and denser"
                            onClick={() => showCompact(true)}
                        >
                            <Rows3 size={15} />
                        </button>
                    )}
                    <div className="overflow-menu" ref={menuRef}>
                        <button
                            type="button"
                            className="overflow-menu-trigger"
                            aria-label="More actions"
                            aria-expanded={menuOpen}
                            onClick={() => setMenuOpen(o => !o)}
                        >
                            <MoreHorizontal size={16} />
                        </button>
                        {menuOpen && (
                            <div className="overflow-menu-dropdown">
                                {onExport && (
                                    <button
                                        type="button"
                                        className="overflow-menu-item"
                                        title={hasChanges ? "Exports the template as last saved" : undefined}
                                        onClick={() => { setMenuOpen(false); onExport(template); }}
                                    >
                                        <Upload size={14} />
                                        Export this template
                                    </button>
                                )}
                                <button
                                    type="button"
                                    className="overflow-menu-item danger"
                                    onClick={() => { setMenuOpen(false); onDelete(template.id); }}
                                >
                                    <Trash2 size={14} />
                                    Delete template
                                </button>
                            </div>
                        )}
                    </div>
                </div>
            </div>

            {compact ? (
                <LogReadView exercises={templateExercises.map(asRead)} exerciseInfo={exercises} onEditExercise={() => showCompact(false)} />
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
                            userGear={userGear}
                            autoFocus={exercise.exerciseId === lastAddedId}
                            groupFlags={groupFlags(templateExercises, i)}
                            onLinkNext={handleLinkNext}
                            onUnlink={handleUnlink}
                        />
                    ))}
                </SortableContext>
                </div>
                <DragOverlay modifiers={overlayModifiers}>
                    {activeExercise && (
                        <ExerciseDragChip name={exercises[activeExercise.exerciseId]?.name ?? "Exercise"} sets={activeExercise.sets.length} />
                    )}
                </DragOverlay>
            </DndContext>
            )}
        </div>
    );
}

export default TemplateDetail;
