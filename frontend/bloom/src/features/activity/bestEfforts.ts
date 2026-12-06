// Best efforts (#52): the server's fastest stretches inside an activity, shaped and formatted for the screens.

import type { components } from "../../assets/js/data/api.gen.ts";
import { formatClock, formatPaceMinKm } from "./activityData.ts";
import type { Range } from "./rangeStats.ts";

type EffortDto = components["schemas"]["BestEffortData"];
type EntryDto = components["schemas"]["BestEffortEntryData"];
type RecordDto = components["schemas"]["BestEffortRecordData"];

export type EffortKind = "Distance" | "Power" | "Speed";

export interface BestEffort {
    /** "400m", "1k", "5k", "10k", "half", "marathon", "power-5m", "speed-20m", ... */
    key: string;
    label: string;
    kind: EffortKind;
    distanceM: number;
    durationS: number;
    /** Where the effort begins, measured from the start of the activity. */
    startDistanceM: number;
    startTimeS: number;
    /** Stream samples around the effort, inclusive: the same indices every chart and the map use. */
    startIndex: number;
    endIndex: number;
    avgSpeedMps: number;
    avgPowerW: number | null;
    /** It beat every earlier effort of its kind when it was set (the very first one is only the baseline). */
    isPr: boolean;
    /** It is the user's best of its kind today. */
    isRecord: boolean;
}

export interface EffortEntry {
    workoutId: string;
    startedAt: string;
    sport: string;
    effort: BestEffort;
}

export interface EffortRecord {
    key: string;
    label: string;
    kind: EffortKind;
    sport: "Running" | "Cycling";
    activities: number;
    best: EffortEntry;
    /** Every time the record improved, oldest first; starts with the baseline and ends with `best`. */
    progression: EffortEntry[];
}

const num = (v: number | string) => Number(v);

export function normalizeEffort(d: EffortDto): BestEffort {
    return {
        key: d.key,
        label: d.label,
        kind: d.kind as EffortKind,
        distanceM: num(d.distanceM),
        durationS: num(d.durationS),
        startDistanceM: num(d.startDistanceM),
        startTimeS: num(d.startTimeS),
        startIndex: num(d.startIndex),
        endIndex: num(d.endIndex),
        avgSpeedMps: num(d.avgSpeedMps),
        avgPowerW: d.avgPowerW == null ? null : num(d.avgPowerW),
        isPr: d.isPr,
        isRecord: d.isRecord,
    };
}

const normalizeEntry = (e: EntryDto): EffortEntry => ({ workoutId: e.workoutId, startedAt: e.startedAt, sport: e.sport, effort: normalizeEffort(e.effort) });

export function normalizeRecord(r: RecordDto): EffortRecord {
    return {
        key: r.key,
        label: r.label,
        kind: r.kind as EffortKind,
        sport: r.sport as EffortRecord["sport"],
        activities: num(r.activities),
        best: normalizeEntry(r.best),
        progression: r.progression.map(normalizeEntry),
    };
}

/** The stretch as a selection (#50 range) over the activity's streams. */
export const effortRange = (e: BestEffort): Range => ({ start: e.startIndex, end: e.endIndex });

/** The headline number: a time over a distance, average power, or average speed. */
export function effortValue(e: BestEffort): string {
    if (e.kind === "Power") return `${e.avgPowerW ?? 0} W`;
    if (e.kind === "Speed") return `${(e.avgSpeedMps * 3.6).toFixed(1)} km/h`;
    return formatClock(e.durationS);
}

/** The number beside it: pace for a distance, the speed or the distance covered for a duration. */
export function effortDetail(e: BestEffort): string {
    if (e.kind === "Distance") return `${formatPaceMinKm(e.durationS / 60 / (e.distanceM / 1000))} /km`;
    if (e.kind === "Power") return `${(e.avgSpeedMps * 3.6).toFixed(1)} km/h`;
    return `${(e.distanceM / 1000).toFixed(1)} km`;
}

/** Where in the activity it happened, e.g. "3.2 km". */
export const effortStart = (e: BestEffort) => `${(e.startDistanceM / 1000).toFixed(1)} km`;
