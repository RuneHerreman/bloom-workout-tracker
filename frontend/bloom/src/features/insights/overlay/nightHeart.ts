import type { GetHeartRateDayOutput, SleepNightData, SleepStageKind } from "../../health/api.ts";
import { toMs } from "../range.ts";

/** Heart rate comes in slots of five minutes; two missing in a row break the line. */
const SLOT = 5;
const BREAK = 3 * SLOT;

/** A moment of the night in minutes after it started; a null value is a break in the line. */
export interface NightPoint { min: number; value: number | null }

/** The night's heart rate from the (one or two) days it lies in. */
export function nightHeart(days: GetHeartRateDayOutput[], night: Pick<SleepNightData, "start" | "end">): NightPoint[] {
    const start = Date.parse(night.start), length = (Date.parse(night.end) - start) / 60_000;
    const points = days.flatMap(d => d.slots.map(s => ({ min: (toMs(d.date) - start) / 60_000 + s.minute + SLOT / 2, value: s.bpm })))
        .filter(p => p.min >= 0 && p.min <= length).sort((a, b) => a.min - b.min);
    return points.flatMap((p, i) => (i && p.min - points[i - 1].min >= BREAK ? [{ min: p.min, value: null }, p] : [p]));
}

const average = (vs: number[]) => (vs.length ? vs.reduce((a, b) => a + b, 0) / vs.length : null);
const known = (points: NightPoint[]) => points.filter((p): p is { min: number; value: number } => p.value != null);

export const nightAverage = (points: NightPoint[]) => average(known(points).map(p => p.value));

/** The heart rate during one stretch of a stage; a stretch shorter than a slot takes the reading around its middle. */
export function stretchHeart(points: NightPoint[], s: { startMin: number; endMin: number }): number | null {
    const inside = known(points).filter(p => p.min >= s.startMin && p.min < s.endMin).map(p => p.value);
    if (inside.length) return average(inside);
    const middle = (s.startMin + s.endMin) / 2;
    return known(points).find(p => Math.abs(p.min - middle) <= SLOT / 2)?.value ?? null;
}

/** The heart rate over every stretch of one stage together. */
export function stageHeart(points: NightPoint[], stages: SleepNightData["stages"], stage: SleepStageKind): number | null {
    const of = stages.filter(s => s.stage === stage);
    return average(known(points).filter(p => of.some(s => p.min >= s.startMin && p.min < s.endMin)).map(p => p.value));
}
