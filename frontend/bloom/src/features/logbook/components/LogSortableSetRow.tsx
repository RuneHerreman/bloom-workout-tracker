import { useRef, useState, type PointerEvent } from "react";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import type { LoggedSet } from "../api.ts";
import DurationInput from "../../templates/components/DurationInput.tsx";
import BodyweightCell from "./BodyweightCell.tsx";
import SetMarkerButton from "./SetMarkerButton.tsx";
import { markerLabel, markerShort } from "../logbookUtils.ts";
import { cardioPace } from "../cardioPace.ts";
import { GripVertical, X } from "../../../components/icons/index.tsx";
import { moveBetweenCells } from "../../../utils/cellNavigation.ts";
import {t} from "../../../i18n/index.ts";

export interface LogRowItem {
    id: string;
    set: LoggedSet;
}

interface LogSortableSetRowProps {
    item: LogRowItem;
    /** Working-set number (warm-ups are not counted). */
    number: number;
    type: string | undefined;
    /** Exercise name, for screen-reader labels. */
    exerciseName: string;
    /** The weight is added to, or taken off, your body weight. */
    bodyweight?: boolean;
    /** The only row of a cardio exercise: no set number, marker or reorder, just the numbers. */
    plain?: boolean;
    onSetChange: (id: string, set: LoggedSet) => void;
    onDelete: (id: string) => void;
}

const toNumber = (raw: string) => (raw === "" ? null : Number(raw));

function LogSortableSetRow({ item, number, type, exerciseName, bodyweight = false, plain = false, onSetChange, onDelete }: LogSortableSetRowProps) {
    const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: item.id });

    const isCardio = type === "Cardio";
    const short = markerShort(item.set.marker);
    const hint = item.set.hint;
    const setLabel = number ? t("set {number}", { number }) : item.set.marker === "WarmUp" ? t("warm-up set") : markerLabel(item.set.marker);
    const label = (field: string) => `${exerciseName}, ${setLabel}, ${field}`;

    // Touch: swipe the row left to show Remove (like Hevy); the × is hidden on touch screens so a tap meant for RIR
    // can't delete a set. A mouse keeps the ×.
    const SWIPE_OPEN = 88;
    const [swipe, setSwipe] = useState(0);
    const [open, setOpen] = useState(false);
    const start = useRef<{ x: number; y: number; dragging: boolean; at: number } | null>(null);
    function onPointerDown(e: PointerEvent) {
        if (e.pointerType !== "touch") return;
        start.current = { x: e.clientX, y: e.clientY, dragging: false, at: 0 };
    }
    function onPointerMove(e: PointerEvent) {
        const s0 = start.current;
        if (!s0) return;
        const dx = e.clientX - s0.x, dy = e.clientY - s0.y;
        if (!s0.dragging && Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy)) s0.dragging = true;
        if (!s0.dragging) return;
        s0.at = Math.max(-SWIPE_OPEN, Math.min(0, (open ? -SWIPE_OPEN : 0) + dx));
        setSwipe(s0.at);
    }
    function onPointerEnd() {
        const s0 = start.current;
        start.current = null;
        if (!s0?.dragging) return;
        setOpen(s0.at < -SWIPE_OPEN / 2);
        setSwipe(0);
    }
    const reveal = swipe !== 0 ? swipe : open ? -SWIPE_OPEN : 0;

    return (
        <div
            ref={setNodeRef}
            className={`set-row${short ? ` has-marker marker-${short.toLowerCase()}` : ""}${swipe !== 0 ? " swiping" : ""}`}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerEnd}
            onPointerCancel={onPointerEnd}
            style={{ transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.4 : 1 }}
            onKeyDown={moveBetweenCells}
        >
            {!plain && (
                <SetMarkerButton
                    marker={item.set.marker}
                    number={number}
                    onChange={marker => onSetChange(item.id, { ...item.set, marker })}
                />
            )}
            {isCardio ? (
                <>
                    <label className="distance-input">
                        <input
                            type="number"
                            inputMode="decimal"
                            enterKeyHint="next"
                            min={0.01}
                            step={0.01}
                            aria-label={label(t("distance in km"))}
                            value={item.set.distance != null ? Math.round(item.set.distance * 100) / 100 : ""}
                            placeholder={hint?.distance != null ? String(Math.round(hint.distance * 100) / 100) : "0"}
                            onFocus={e => e.target.select()}
                            onChange={e => {
                                const km = toNumber(e.target.value);
                                onSetChange(item.id, { ...item.set, distance: km == null || km <= 0 ? null : km, distanceUnit: "km" });
                            }}
                        />
                        <span className="unit-label" aria-hidden>km</span>
                    </label>
                    <DurationInput
                        value={item.set.duration ?? null}
                        placeholder={hint?.duration ?? null}
                        label={label("duration")}
                        onChange={v => onSetChange(item.id, { ...item.set, duration: v })}
                    />
                    <span className="cardio-pace">{cardioPace(item.set.duration ?? hint?.duration, item.set.distance ?? hint?.distance, exerciseName) ?? "–"}</span>
                </>
            ) : (
                <>
                    <input
                        type="number"
                        inputMode="numeric"
                        enterKeyHint="next"
                        min={0}
                        aria-label={label("reps")}
                        value={item.set.reps ?? ""}
                        placeholder={hint?.reps != null ? String(hint.reps) : "—"}
                        onFocus={e => e.target.select()}
                        onChange={e => onSetChange(item.id, { ...item.set, reps: toNumber(e.target.value) })}
                    />
                    {bodyweight ? (
                        <BodyweightCell set={item.set} label={label} onChange={weight => onSetChange(item.id, { ...item.set, weight })} />
                    ) : <label className="weight-cell">
                        <input
                            type="number"
                            inputMode="decimal"
                            enterKeyHint="next"
                            step="any"
                            min={0}
                            aria-label={label(t("weight in kg"))}
                            value={item.set.weight ?? ""}
                            placeholder={hint?.weight != null ? String(hint.weight) : "0"}                            onFocus={e => e.target.select()}
                            onChange={e => onSetChange(item.id, { ...item.set, weight: toNumber(e.target.value) })}
                        />
                        <span className="unit-label" aria-hidden>kg</span>
                    </label>}
                    <input
                        type="number"
                        inputMode="numeric"
                        enterKeyHint="next"
                        min={0}
                        max={10}
                        aria-label={label(t("reps in reserve"))}
                        value={item.set.rir ?? ""}
                        placeholder={hint?.rir != null ? String(hint.rir) : "—"}
                        onFocus={e => e.target.select()}
                        onChange={e => onSetChange(item.id, { ...item.set, rir: toNumber(e.target.value) })}
                    />
                </>
            )}
            {reveal !== 0 && (
                <button type="button" className="set-swipe-remove" style={{ transform: `translateX(${SWIPE_OPEN + reveal}px)` }}
                    aria-label={t("Remove {setLabel}", { setLabel })} onClick={() => { setOpen(false); onDelete(item.id); }}>
                    <span className="ui-label">{t("Remove")}</span>
                </button>
            )}
            {!plain && <span className="set-actions">
                <button
                    type="button"
                    className="set-delete"
                    tabIndex={-1}
                    aria-label={t("Remove {setLabel}", { setLabel })}
                    onClick={() => onDelete(item.id)}
                >
                    <X size={12} />
                </button>
                <span
                    className="set-drag-handle"
                    {...attributes}
                    {...listeners}
                    tabIndex={-1}
                    aria-label={t("Reorder {setLabel}", { setLabel })}
                >
                    <GripVertical size={14} />
                </span>
            </span>}
        </div>
    );
}

export default LogSortableSetRow;