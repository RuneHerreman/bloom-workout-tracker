import { newId } from "../../../utils/id.ts";
import { useToast } from "../../../context/ToastContext.tsx";
import { useMemo, useState, useRef } from "react";
import { DndContext, closestCenter, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, verticalListSortingStrategy, arrayMove, useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { peekLogs, type LoggedExercise, type LoggedSet } from "../api.ts";
import { bestLoggedKg, weightDoubt } from "../weightDoubt.ts";
import type { Exercise } from "../../exercises/api.ts";
import Button from "../../../components/ui/Button.tsx";
import LogSortableSetRow, { type LogRowItem } from "./LogSortableSetRow.tsx";
import { isFit, parseGpx, formatDuration, clearPrefill, prefillSetFromGpx, type GpxStats } from "../gpxUtils.ts";
import { fitKey, fitSummary, peekFit } from "../trackFile.ts";
import { useLoad } from "../../insights/metric/useLoad.ts";
import AttachTrack from "./AttachTrack.tsx";
import { workingSetNumbers, duplicateSet, defaultSet } from "../logbookUtils.ts";
import InfoHint from "../../../components/general/InfoHint.tsx";
import ExerciseNote from "../../../components/general/ExerciseNote.tsx";
import GearPicker from "../../../components/general/GearPicker.tsx";
import SupersetLink from "../../../components/general/SupersetLink.tsx";
import { groupAttrs, groupLabel, type GroupFlags } from "../../../utils/exerciseGroups.ts";
import { Plus as PlusIcon, Activity, GripVertical, Upload, X, MapPin, StickyNote, Link2, ArrowLeftRight } from "../../../components/icons/index.tsx";
import { muscleLine } from "../../../utils/muscleLine.ts";
import { useMountEffect } from "../../../hooks/useMountEffect.ts";
import { useFeature, usePreferences } from "../../../context/PreferencesContext.tsx";
import CardioSessionFuel from "../../cardio-fuel/CardioSessionFuel.tsx";
import { parseDuration } from "../../templates/templateUtils.ts";
import ExerciseHeartRate from "./ExerciseHeartRate.tsx";
import RoutePreview from "./RoutePreview.tsx";
import Skeleton from "../../../components/general/Skeleton.tsx";
import InjuryFlag from "../../injuries/InjuryFlag.tsx";
import type { InjuryFlagData } from "../../injuries/useInjuryFlags.ts";
import {t} from "../../../i18n/index.ts";

interface LogExerciseCardProps {
    id: string;
    exercise: LoggedExercise;
    exerciseInfo?: Exercise;
    onSetsChange: (exerciseOrder: number, sets: LoggedSet[]) => void;
    onDelete: (exerciseOrder: number) => void;
    /** `startedAt`: when the file says it began, if it was read by the server. */
    onGpxChange?: (exerciseOrder: number, gpxData: string | null, startedAt?: string) => void;
    onOpenLog?: (id: string, changed: boolean) => void;
    onNoteChange?: (exerciseOrder: number, note: string) => void;
    onGearChange?: (exerciseOrder: number, gear: string[]) => void;
    /** The user's gear closet, offered in the gear picker. */
    userGear?: string[];
    autoFocus?: boolean;
    /** Id of the saved workout. */
    activityId?: string;
    /** The analysis page of this exercise's route, when the saved workout has one for it. */
    analysisTo?: string;
    /** It has a GPS track that is still on its way: the map's place is kept. */
    trackLoading?: boolean;
    /** Its simplified line, drawn in that place until the track is in; null when it has none (no GPS), undefined while that isn't known. */
    trackLine?: string | null;
    /** Where this exercise stands in a superset/circuit, and whether it can be linked with the next one. */
    groupFlags?: GroupFlags;
    onLinkNext?: (exerciseOrder: number) => void;
    onUnlink?: (exerciseOrder: number) => void;
    /** Left out: no swapping (a saved log). */
    onSwap?: (exerciseOrder: number) => void;
    /** An injury says to avoid it: named on the card, with a way out. */
    injury?: InjuryFlagData;
    onLeaveOut?: (exerciseOrder: number) => void;
}

function RirHeader() {
    return (
        <p className="set-grid-header-hint">
            {t("RIR")}
            <InfoHint title={t("Reps in Reserve")} label={t("What does RIR mean?")}>
                <p>{t("How many more reps you could have done before failure.")}</p>
                <ul className="info-hint-scale">
                    <li><b>0</b>{" "}{t("All-out — no reps left")}</li>
                    <li><b>1–2</b>{" "}{t("Hard working set")}</li>
                    <li><b>3–4</b>{" "}{t("Moderate, good for volume")}</li>
                    <li><b>5+</b>{" "}{t("Easy / warm-up territory")}</li>
                </ul>
            </InfoHint>
        </p>
    );
}

function BodyweightHeader() {
    return (
        <p className="set-grid-header-hint">
            {t("BW ± kg")}
            <InfoHint title={t("Body weight and extra")} label={t("What does the weight mean here?")}>
                <p>{t("This exercise moves your body weight, so enter only the difference:")}</p>
                <ul className="info-hint-scale">
                    <li><b>+</b>{" "}{t("Weight you added, like a belt")}</li>
                    <li><b>−</b>{" "}{t("Weight a machine took off: type −, or tap + on a phone")}</li>
                    <li><b>0</b>{" "}{t("Just your body weight")}</li>
                </ul>
            </InfoHint>
        </p>
    );
}

function SetHeader() {
    return (
        <p className="set-grid-header-hint">
            {t("Set")}
            <InfoHint title={t("Set types")} label={t("About set types")}>
                <p>{t("Tap a set number to mark it:")}</p>
                <ul className="info-hint-scale">
                    <li><b className="marker-w">W</b>{" "}{t("Warm-up — not counted")}</li>
                    <li><b className="marker-d">D</b>{" "}{t("Drop set")}</li>
                    <li><b className="marker-f">F</b>{" "}{t("Taken to failure")}</li>
                </ul>
            </InfoHint>
        </p>
    );
}

function LogExerciseCard({ id, exercise, exerciseInfo, onSetsChange, onDelete, onGpxChange, onOpenLog, onNoteChange, onGearChange, userGear = [], autoFocus, activityId, analysisTo, trackLoading = false, trackLine, groupFlags, onLinkNext, onUnlink, onSwap, injury, onLeaveOut }: LogExerciseCardProps) {
    const { showToast } = useToast();
    const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id });
    const cardRef = useRef<HTMLDivElement>(null);

    useMountEffect(() => {
        if (!autoFocus) return;
        const firstInput = cardRef.current?.querySelector<HTMLInputElement>('section input');
        firstInput?.focus();
        firstInput?.select();
        cardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
    const [gpxStats, setGpxStats] = useState<GpxStats | null>(() =>
        exercise.gpxData ? parseGpx(exercise.gpxData) : null
    );
    // The track can arrive after the card (cached logs leave it out until the fresh answer).
    const [seenGpx, setSeenGpx] = useState(exercise.gpxData);
    if (seenGpx !== exercise.gpxData && exercise.gpxData) {
        setSeenGpx(exercise.gpxData);
        setGpxStats(parseGpx(exercise.gpxData));
    }
    // A FIT file only says what is in it through the server; a saved log has its own analysis for that.
    const fit = isFit(exercise.gpxData) ? exercise.gpxData : null;
    const stored = !!analysisTo;
    const fitRead = useLoad(fit && !stored ? fitKey(fit) : null, () => fitSummary(fit!), () => (fit ? peekFit(fit) : undefined));
    const line = stored || !fit ? trackLine : fitRead.data?.line;
    const [noteOpen, setNoteOpen] = useState(() => !!exercise.note);
    const [noteAutoFocus, setNoteAutoFocus] = useState(false);

    const [items, setItems] = useState<LogRowItem[]>(() =>
        [...exercise.sets]
            .sort((a, b) => a.order - b.order)
            .map(set => ({ id: `set-${set.order}-${set.type}`, set }))
    );

    function pushChange(updated: LogRowItem[]) {
        onSetsChange(exercise.order, updated.map((item, i) => ({ ...item.set, order: i + 1 })));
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

    function handleSetChange(itemId: string, updatedSet: LoggedSet) {
        const updated = items.map(item => item.id === itemId ? { ...item, set: updatedSet } : item);
        setItems(updated);
        pushChange(updated);
    }

    function handleDeleteSet(itemId: string) {
        const before = items;
        const updated = items.filter(item => item.id !== itemId);
        setItems(updated);
        pushChange(updated);
        // A set gone by a slip of the thumb comes back with one tap.
        showToast({ message: t("Set removed"), actionLabel: t("Undo"), onAction: () => { setItems(before); pushChange(before); } });
    }

    const exerciseType = exerciseInfo?.type ?? "Strength";
    const exerciseName = exerciseInfo?.name ?? t("Unknown exercise");
    const isCardio = exerciseType === "Cardio";
    const bodyweight = !!exerciseInfo?.bodyweightShare;
    const bestKg = useMemo(() => bestLoggedKg(peekLogs() ?? [], exercise.exerciseId, activityId), [exercise.exerciseId, activityId]);
    // Bodyweight exercises only log the difference, so there twice as much is normal.
    const doubt = isCardio || bodyweight ? null : weightDoubt(items.map(i => i.set), bestKg);
    const cardioModule = useFeature("cardio");
    const { preferences } = usePreferences();
    const plainCardio = isCardio && items.length === 1;
    const bodyClass = `log-body ${isCardio ? "is-cardio" : "is-strength"}${plainCardio ? " is-plain" : ""}${bodyweight ? " is-bodyweight" : ""}`;
    const numbers = workingSetNumbers(items.map(i => i.set));
    const gear = exercise.gear ?? [];
    // Gear is a cardio thing (shoes, bikes); other exercises only show it once something is attached.
    const showGear = !!onGearChange && (isCardio || gear.length > 0);

    function handleAttach(file: string, stats: GpxStats, startedAt?: string) {
        setGpxStats(stats);
        onGpxChange?.(exercise.order, file, startedAt);
        // A track is one session: fill the first set's empty distance/duration from it. With "Distance from GPS track"
        // its distance replaces a typed one too, for a lone set (intervals share one track, as on the server).
        const first = items[0];
        if (!isCardio || !first) return;
        const filled = prefillSetFromGpx(first.set, stats, preferences.loggingAids.trackDistance && items.length === 1);
        if (filled.distance !== first.set.distance || filled.duration !== first.set.duration) handleSetChange(first.id, filled);
    }

    function handleRemoveGpx() {
        const first = items[0], stats = fit ? fitRead.data ?? gpxStats : gpxStats;
        if (first && stats) handleSetChange(first.id, clearPrefill(first.set, stats));
        setGpxStats(null);
        onGpxChange?.(exercise.order, null);
    }

    function handleAddSet() {
        // Same numbers as the row above, as a regular working set.
        const last = items[items.length - 1]?.set;
        const newSet: LoggedSet = last
            ? duplicateSet(last, items.length + 1)
            : defaultSet(exerciseType, items.length + 1);
        const updated = [...items, { id: newId(), set: newSet }];
        setItems(updated);
        pushChange(updated);
    }

    // Long runs and rides: what to drink and eat, worked out from the time on this card.
    const cardioSeconds = isCardio ? items.reduce((sum, i) => { const [h, m, sec] = parseDuration(i.set.duration ?? i.set.hint?.duration ?? null); return sum + h * 3600 + m * 60 + sec; }, 0) : 0;
    const discipline = exerciseInfo?.discipline;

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
                    <h3 className="exercise-name">{label && <span className="exercise-group-label" title={t("Superset / circuit")}>{label}</span>}{exerciseName}</h3>
                    <p className="exercise-info" title={exerciseInfo?.targetMuscles.join(", ")}>{exerciseType} · {muscleLine(exerciseInfo?.targetMuscles)}</p>
                </div>
                <div className="exercise-card-actions">
                    <ExerciseHeartRate exerciseOrder={exercise.order} name={exerciseName} />
                    {isCardio && cardioModule && (discipline === "Run" || discipline === "Ride") && <CardioSessionFuel sport={discipline} seconds={cardioSeconds} />}
                    <span className="exercise-drag-handle" {...attributes} {...listeners} tabIndex={-1} aria-label={t("Reorder {exerciseName}", { exerciseName })}><GripVertical size={16} /></span>
                    {onSwap && exerciseInfo && (
                        <Button variant="ghost" size="sm" iconOnly icon={<ArrowLeftRight size={14} />} className="exercise-delete-btn exercise-swap-btn" label={t("Swap {exerciseName}", { exerciseName })} onClick={() => onSwap(exercise.order)} />
                    )}
                    <Button variant="ghost" size="sm" iconOnly icon={<X size={14} />} className="exercise-delete-btn" tabIndex={-1} label={t("Remove {exerciseName}", { exerciseName })} onClick={() => onDelete(exercise.order)} />
                </div>
                {/* The track as a map under the exercise's name: one track or three, each sits with its exercise. */}
                {/* One map for both, so the full track takes over from the line without the map being rebuilt. */}
                {isCardio && cardioModule && (fit ? line : exercise.gpxData || line) && <RoutePreview gpx={fit ? null : exercise.gpxData} line={line ?? undefined} analysisTo={analysisTo} />}
                {isCardio && cardioModule && trackLoading && line === undefined && <div className="log-route-preview" aria-busy="true"><Skeleton height="100%" /></div>}
            </header>
            <InjuryFlag flag={injury} name={exerciseName} onSwap={onSwap && (() => onSwap(exercise.order))} onLeaveOut={onLeaveOut && (() => onLeaveOut(exercise.order))} />
            {noteOpen && onNoteChange && (
                <ExerciseNote
                    value={exercise.note ?? ""}
                    autoFocus={noteAutoFocus}
                    onChange={v => onNoteChange(exercise.order, v)}
                    onClose={() => setNoteOpen(false)}
                />
            )}
            <section className={bodyClass}>
                <div className="set-grid-header">
                    {plainCardio ? <span /> : <SetHeader />}
                    {isCardio ? (
                        <><p>{t("Distance")}</p><p>{t("Duration")}</p><p>{t("Pace")}</p></>
                    ) : (
                        <><p>{t("Reps")}</p>{bodyweight ? <BodyweightHeader /> : <p>{t("Weight")}</p>}<RirHeader /></>
                    )}
                    <span />
                </div>
                <DndContext collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
                    <SortableContext items={items.map(i => i.id)} strategy={verticalListSortingStrategy}>
                        {items.map((item, index) => (
                            <LogSortableSetRow
                                key={item.id}
                                item={item}
                                number={numbers[index]}
                                type={exerciseType}
                                exerciseName={exerciseName}
                                bodyweight={bodyweight}
                                plain={plainCardio}
                                onSetChange={handleSetChange}
                                onDelete={handleDeleteSet}
                            />
                        ))}
                    </SortableContext>
                </DndContext>
            </section>
            {doubt && <p className="log-weight-doubt" role="status">{doubt}</p>}
            <section className="exercise-footer">
                <Button variant="ghost" icon={<PlusIcon size={15} />} onClick={handleAddSet}>{isCardio ? t("Add interval") : t("Add set")}</Button>
                {!noteOpen && onNoteChange && (
                    <Button variant="ghost" icon={<StickyNote size={14} />}
                        onClick={() => { setNoteAutoFocus(true); setNoteOpen(true); }}>{t("Note")}</Button>
                )}
                {groupFlags?.canLinkNext && !groupFlags.linkedNext && onLinkNext && (
                    // Touch screens only (CSS): with a mouse the link appears between the cards on hover.
                    <Button variant="ghost" className="superset-footer-btn" icon={<Link2 size={14} />} onClick={() => onLinkNext(exercise.order)}>{t("Superset")}</Button>
                )}
                {showGear && (
                    <GearPicker
                        selected={gear}
                        available={userGear}
                        onChange={g => onGearChange?.(exercise.order, g)}
                    />
                )}
                {isCardio && cardioModule && !trackLoading && (
                    gpxStats || fit ? (
                        // Not saved yet, so no analysis: the track's numbers, and the file can still go.
                        !stored ? (
                            <div className="gpx-stats">
                                <GpxSummary stats={fit ? fitRead.data ?? gpxStats : gpxStats} indoor={!!fit && !line} />
                                <button className="gpx-remove" onClick={handleRemoveGpx} aria-label={t("Remove file")}><X size={11} /></button>
                            </div>
                        // Without a map there is nothing above to open it from.
                        ) : fit && line === null ? <Button variant="ghost" icon={<Activity size={14} />} to={analysisTo}>{t("Analysis")}</Button> : null
                    ) : <AttachTrack activityId={activityId} onAttach={handleAttach} onOpenLog={onOpenLog} />
                )}
            </section>
            {groupFlags && onLinkNext && onUnlink && (groupFlags.linkedNext || groupFlags.canLinkNext) && (
                <SupersetLink
                    linked={groupFlags.linkedNext}
                    circuit={groupFlags.groupSize >= 3}
                    onLink={() => onLinkNext(exercise.order)}
                    onUnlink={() => onUnlink(exercise.order)}
                />
            )}
        </div>
    );
}

/** What the attached file recorded, on one line; only that there is one while that isn't known (offline). */
function GpxSummary({ stats, indoor }: { stats: GpxStats | null; indoor: boolean }) {
    const Icon = indoor ? Activity : MapPin;
    if (!stats) return <span className="gpx-values"><Upload size={14} className="gpx-stats-icon" aria-hidden /><span>{t("Activity file")}</span></span>;
    return (
        <span className="gpx-values">
            <Icon size={14} className="gpx-stats-icon" aria-hidden />
            {stats.distanceKm > 0 && <span>{stats.distanceKm.toFixed(2)} km</span>}
            {stats.durationMs > 0 && <span>{formatDuration(stats.durationMs)}</span>}
            {stats.elevationGainM > 0 && <span title={t("Climb")}>+{Math.round(stats.elevationGainM)} m</span>}
        </span>
    );
}

export default LogExerciseCard;