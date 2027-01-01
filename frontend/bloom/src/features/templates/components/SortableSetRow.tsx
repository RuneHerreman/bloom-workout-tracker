import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical, X } from "../../../components/icons/index.tsx";
import type { PlannedSet } from "../api.ts";
import DurationInput from "./DurationInput.tsx";
import SetMarkerButton from "../../logbook/components/SetMarkerButton.tsx";
import { markerLabel, markerShort } from "../../logbook/logbookUtils.ts";
import { moveBetweenCells } from "../../../utils/cellNavigation.ts";
import {t} from "../../../i18n/index.ts";

export interface RowItem {
    id: string;
    set: PlannedSet;
}

function SortableSetRow({ item, number, type, exerciseName, onSetChange, onDelete }: {
    item: RowItem;
    /** Working-set number (warm-ups are not counted), as in the logbook. */
    number: number;
    type: string | undefined;
    /** Exercise name, for screen-reader labels. */
    exerciseName: string;
    onSetChange: (id: string, set: PlannedSet) => void;
    onDelete: (id: string) => void;
}) {
    const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: item.id });
    const short = markerShort(item.set.marker);
    const setLabel = number ? t("set {value}", { value: number }) : item.set.marker === "WarmUp" ? t("warm-up set") : markerLabel(item.set.marker);
    const label = (field: string) => `${exerciseName}, ${setLabel}, ${field}`;

    return (
        <div
            ref={setNodeRef}
            className={`set-row${short ? ` has-marker marker-${short.toLowerCase()}` : ""}`}
            onKeyDown={moveBetweenCells}
            style={{
                transform: CSS.Transform.toString(transform),
                transition,
                opacity: isDragging ? 0.4 : 1,
                position: isDragging ? "relative" : undefined,
                zIndex: isDragging ? 1 : undefined,
            }}
        >
            <SetMarkerButton marker={item.set.marker} number={number} cardio={type === "Cardio"} onChange={marker => onSetChange(item.id, { ...item.set, marker })} />
            {type === "Cardio" ? (
                <>
                    <div className="distance-input">
                        <input
                            type="number"
                            inputMode="decimal"
                            min={0.01}
                            step={0.01}
                            aria-label={label(t("distance in km"))}
                            value={item.set.distance != null ? Math.round(item.set.distance * 100) / 100 : ""}
                            placeholder="0"
                            onChange={e => {
                                const km = e.target.value === "" ? null : Number(e.target.value);
                                onSetChange(item.id, { ...item.set, distance: km == null || km <= 0 ? null : km, distanceUnit: "km" });
                            }}
                        />
                        <span className="unit-label">km</span>
                    </div>
                    <DurationInput
                        value={item.set.duration ?? null}
                        label={label("duration")}
                        onChange={v => onSetChange(item.id, { ...item.set, duration: v })}
                    />
                </>
            ) : (
                <>
                <input
                    type="number"
                    min={0}
                    aria-label={label("reps")}
                    value={item.set.reps ?? ""}
                    onChange={e => onSetChange(item.id, {
                        ...item.set,
                        reps: e.target.value === "" ? null : Number(e.target.value),
                    })}
                />
                <input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={10}
                    aria-label={label(t("target reps in reserve"))}
                    placeholder="—"
                    value={item.set.rir ?? ""}
                    onChange={e => onSetChange(item.id, {
                        ...item.set,
                        rir: e.target.value === "" ? null : Math.min(10, Math.max(0, Math.round(Number(e.target.value)))),
                    })}
                />
                </>
            )}
            <span className="set-actions">
                <button type="button" className="set-delete" tabIndex={-1} aria-label={t("Remove {setLabel}", { setLabel })} onClick={() => onDelete(item.id)}><X size={12} /></button>
                <span className="set-drag-handle" {...attributes} {...listeners} tabIndex={-1} aria-label={t("Reorder {setLabel}", { setLabel })}><GripVertical size={14} /></span>
            </span>
        </div>
    );
}

export default SortableSetRow;