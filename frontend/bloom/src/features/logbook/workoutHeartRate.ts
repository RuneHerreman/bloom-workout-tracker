import { createContext, useContext } from "react";
import type { HrPoint, SetPeak } from "./setPeaks.ts";
import { locale } from "../../i18n/index.ts";

/** The recorded heart rate of the open log, for its set rows and exercise popups (null: no recording, or per-set is off). */
export interface WorkoutHr {
    /** When the recording started (ms). */
    start: number;
    points: HrPoint[];
    /** Confirmed peaks; empty until you confirm them on the heart-rate row. */
    peaks: SetPeak[];
    /** A set's peak bpm, by exercise and set order. */
    bpmOf: (exerciseOrder: number, setOrder: number) => number | null;
}

/** A clock time for a moment of the recording ("11:04"). */
export const clock = (ms: number) => new Date(ms).toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" });

export const WorkoutHrContext = createContext<WorkoutHr | null>(null);
export const useWorkoutHr = () => useContext(WorkoutHrContext);
