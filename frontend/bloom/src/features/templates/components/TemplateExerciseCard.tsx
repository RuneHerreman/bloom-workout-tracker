import { muscleLine } from "../../../utils/muscleLine.ts";
import { newId } from "../../../utils/id.ts";
import { useState, useRef } from "react";
import { DndContext, closestCenter, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, verticalListSortingStrategy, arrayMove, useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import type { TemplateExercise, PlannedSet } from "../api.ts";
import type { Exercise } from "../../exercises/api.ts";
import Button from "../../../components/ui/Button.tsx";
import SortableSetRow, { type RowItem } from "./SortableSetRow.tsx";
import ExerciseLoadButton from "./ExerciseLoadButton.tsx";
import type { LoadStyle } from "../api.ts";
import { usePreferences } from "../../../context/PreferencesContext.tsx";
import ExerciseNote from "../../../components/general/ExerciseNote.tsx";
import GearPicker from "../../../components/general/GearPicker.tsx";
import SupersetLink from "../../../components/general/SupersetLink.tsx";
import { groupAttrs, groupLabel, type GroupFlags } from "../../../utils/exerciseGroups.ts";
import { Plus as PlusIcon, GripVertical, X, StickyNote, Link2, ArrowLeftRight } from "../../../components/icons/index.tsx";
import { useMountEffect } from "../../../hooks/useMountEffect.ts";
import CardioSessionFuel from "../../cardio-fuel/CardioSessionFuel.tsx";
import InjuryFlag from "../../injuries/InjuryFlag.tsx";
import type { InjuryFlagData } from "../../injuries/useInjuryFlags.ts";
import { isNumbered } from "../../logbook/logbookUtils.ts";
import {t} from "../../../i18n/index.ts";

interface TemplateExerciseCardProps {
    id: string;
    exercise: TemplateExercise;
    exerciseInfo?: Exercise;
    onSetsChange?: (exerciseId: string, sets: PlannedSet[]) => void;
    onDelete?: (exerciseId: string) => void;
    onNoteChange?: (exerciseId: string, note: string) => void;
    onGearChange?: (exerciseId: string, gear: string[]) => void;
    /** This exercise's own way of spreading suggested weights; null fields follow Settings. */
    onLoadChange?: (exerciseId: string, loadStyle: LoadStyle | null, backOffPercent: number | null) => void;
    userGear?: string[];
    autoFocus?: boolean;
    /** Where this exercise stands in a superset/circuit, and whether it can be linked with the next one. */
    groupFlags?: GroupFlags;
    onLinkNext?: (exerciseId: string) => void;
    onUnlink?: (exerciseId: string) => void;
    onSwap?: (exerciseId: string) => void;
    /** An injury says to avoid it. Leaving it out is up to each workout, not the template. */
    injury?: InjuryFlagData;
}

function TemplateExerciseCard({ id, exercise, exerciseInfo, onSetsChange, onDelete, onNoteChange, onGearChange, onLoadChange, userGear = [], autoFocus, groupFlags, onLinkNext, onUnlink, onSwap, injury }: TemplateExerciseCardProps) {
    const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id });
    const cardRef = useRef<HTMLDivElement>(null);

    useMountEffect(() => {
        if (!autoFocus) return;
        const firstInput = cardRef.current?.querySelector<HTMLInputElement>('section input');
        firstInput?.focus();
        firstInput?.select();
        cardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
    const [noteOpen, setNoteOpen] = useState(() => !!exercise.note);
    const [noteAutoFocus, setNoteAutoFocus] = useState(false);
    const [items, setItems] = useState<RowItem[]>(() =>
        [...exercise.sets]
            .sort((a, b) => a.order - b.order)
            .map(set => ({ id: `set-${set.order}-${set.type}`, set }))
    );

    function pushChange(updated: RowItem[]) {
        onSetsChange?.(exercise.exerciseId, updated.map((item, i) => ({ ...item.set, order: i + 1 })));
    }

    function handleDragEnd(event: DragEndEvent) {
        const { active, over } = event;
        if (!over || active.id === over.id) return;
        const oldIndex = items.findIndex(item => item.id === active.id);
        const newIndex = items.findIndex(item => item.id === over.id);
        const reordered = arrayMove(items, oldIndex, newIndex);
        setItems(reordered);
        pushChange(reordered);
    }

    function handleSetChange(itemId: string, updatedSet: PlannedSet) {
        const updated = items.map(item => item.id === itemId ? { ...item, set: updatedSet } : item);
        setItems(updated);
        pushChange(updated);
    }

    function handleDeleteSet(itemId: string) {
        const updated = items.filter(item => item.id !== itemId);
        setItems(updated);
        pushChange(updated);
    }

    const exerciseType = exerciseInfo?.type ?? "Strength";
    const bodyClass = `detail-body ${exerciseType === "Cardio" ? "is-cardio" : "is-strength"}`;
    const gear = exercise.gear ?? [];
    // Gear is a cardio thing (shoes, bikes); other exercises only show it once something is attached.
    const showGear = !!onGearChange && (exerciseType === "Cardio" || gear.length > 0);
    const { preferences } = usePreferences();
    // Only where weights are suggested: elsewhere how they'd be spread means nothing.
    const showLoad = !!onLoadChange && exerciseType !== "Cardio"
        && preferences.modules.trainingScience && preferences.feedback.adjustedWeightSuggestions;
    // Long runs and rides: the planned time, for the fuel button.
    const discipline = exerciseType === "Cardio" && preferences.modules.cardio ? exerciseInfo?.discipline : null;
    const plannedSeconds = items.reduce((sum, i) => { const [h, m, s] = (i.set.duration ?? "").split(":").map(Number); return sum + (h || 0) * 3600 + (m || 0) * 60 + (s || 0); }, 0);
    let working = 0;
    const numbers = items.map(i => isNumbered(i.set.marker) ? ++working : 0);

    function handleAddSet() {
        const last = items[items.length - 1]?.set;
        const newSet: PlannedSet = last
            ? { ...last, order: items.length + 1 }
            : exerciseType === "Cardio"
                ? { type: "Cardio", order: items.length + 1, reps: null, duration: "00:30:00", distance: 5, distanceUnit: "km" }
                : { type: exerciseType, order: items.length + 1, reps: 10, duration: null, distance: null, distanceUnit: null };
        const updated = [...items, { id: newId(), set: newSet }];
        setItems(updated);
        pushChange(updated);
    }

    const grouping = groupAttrs(exercise.group, groupFlags);
    const label = groupLabel(exercise);

    return (
        <div
            ref={node => { setNodeRef(node); (cardRef as React.MutableRefObject<HTMLDivElement | null>).current = node; }}
            className={`exercise-card${grouping.className}`}
            data-exercise-id={id}
            {...grouping.data}
            style={{ transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.4 : 1 }}
        >
            <header>
                <div>
                    <h3 className="exercise-name">{label && <span className="exercise-group-label" title={t("Superset / circuit")}>{label}</span>}{exerciseInfo?.name}</h3>
                    <p className="exercise-info" title={exerciseInfo?.targetMuscles.join(", ")}>{exerciseInfo?.type} · {muscleLine(exerciseInfo?.targetMuscles)}</p>
                </div>
                <div className="exercise-card-actions">
                    {(discipline === "Run" || discipline === "Ride") && <CardioSessionFuel sport={discipline} seconds={plannedSeconds} />}
                    <span className="exercise-drag-handle" {...attributes} {...listeners} tabIndex={-1} aria-label={t("Reorder {name}", { name: exerciseInfo?.name ?? t("exercise") })}><GripVertical size={16} /></span>
                    {onSwap && exerciseInfo && (
                        <Button variant="ghost" size="sm" iconOnly icon={<ArrowLeftRight size={14} />} className="exercise-delete-btn exercise-swap-btn" label={t("Swap {name}", { name: exerciseInfo.name })} onClick={() => onSwap(exercise.exerciseId)} />
                    )}
                    <Button variant="ghost" size="sm" iconOnly icon={<X size={14} />} className="exercise-delete-btn" tabIndex={-1} label={t("Remove {name}", { name: exerciseInfo?.name ?? t("exercise") })} onClick={() => onDelete?.(exercise.exerciseId)} />
                </div>
            </header>
            {exerciseInfo && <InjuryFlag flag={injury} name={exerciseInfo.name} onSwap={onSwap && (() => onSwap(exercise.exerciseId))} />}
            {noteOpen && onNoteChange && (
                <ExerciseNote
                    value={exercise.note ?? ""}
                    autoFocus={noteAutoFocus}
                    placeholder={t("Coaching cues, tempo, setup…")}
                    onChange={v => onNoteChange(exercise.exerciseId, v)}
                    onClose={() => setNoteOpen(false)}
                />
            )}
            <section className={bodyClass}>
                <div className="set-grid-header">
                    <p>{t("Set")}</p>
                    {exerciseType === "Cardio" ? (
                        <><p>{t("Distance")}</p><p>{t("Duration")}</p></>
                    ) : (
                        <><p>{t("Reps")}</p><p title={t("Reps in reserve to aim for")}>{t("RIR")}</p></>
                    )}
                    <span />
                </div>
                <DndContext collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
                    <SortableContext items={items.map(i => i.id)} strategy={verticalListSortingStrategy}>
                        {items.map((item, index) => (
                            <SortableSetRow
                                key={item.id}
                                item={item}
                                number={numbers[index]}
                                type={exerciseType}
                                exerciseName={exerciseInfo?.name ?? t("exercise")}
                                onSetChange={handleSetChange}
                                onDelete={handleDeleteSet}
                            />
                        ))}
                    </SortableContext>
                </DndContext>
            </section>
            <section className="exercise-footer">
                <Button variant="ghost" icon={<PlusIcon size={15} />} onClick={handleAddSet}>{t("Add set")}</Button>
                {!noteOpen && onNoteChange && (
                    <Button variant="ghost" icon={<StickyNote size={14} />}
                        onClick={() => { setNoteAutoFocus(true); setNoteOpen(true); }}>{t("Note")}</Button>
                )}
                {showLoad && (
                    <ExerciseLoadButton exerciseId={exercise.exerciseId} loadStyle={exercise.loadStyle} backOffPercent={exercise.backOffPercent}
                        onChange={(style, percent) => onLoadChange!(exercise.exerciseId, style, percent)} />
                )}
                {groupFlags?.canLinkNext && !groupFlags.linkedNext && onLinkNext && (
                    // Touch screens only (CSS): with a mouse the link appears between the cards on hover.
                    <Button variant="ghost" className="superset-footer-btn" icon={<Link2 size={14} />} onClick={() => onLinkNext(exercise.exerciseId)}>{t("Superset")}</Button>
                )}
                {showGear && (
                    <GearPicker
                        selected={gear}
                        available={userGear}
                        onChange={g => onGearChange?.(exercise.exerciseId, g)}
                    />
                )}
            </section>
            {groupFlags && onLinkNext && onUnlink && (groupFlags.linkedNext || groupFlags.canLinkNext) && (
                <SupersetLink
                    linked={groupFlags.linkedNext}
                    circuit={groupFlags.groupSize >= 3}
                    onLink={() => onLinkNext(exercise.exerciseId)}
                    onUnlink={() => onUnlink(exercise.exerciseId)}
                />
            )}
        </div>
    );
}

export default TemplateExerciseCard;