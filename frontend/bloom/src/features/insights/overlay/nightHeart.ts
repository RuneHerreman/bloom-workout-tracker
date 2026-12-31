import type { GetHeartRateDayOutput, SleepNightData, SleepStageKind } from "../../health/api.ts";
import { NIGHT_BREAK } from "../../../components/charts/nightReading.ts";
import { averageEvery, DETAIL_S } from "../pages/closeUps.ts";
import { toMs } from "../range.ts";

const SLOT = 5;

/** A day's readings per minute, or its five-minute averages when that is all there is; `min` after midnight, in the middle of what it stands for. */
const readingsOf = (d: GetHeartRateDayOutput): { min: number; value: number }[] => (d.detail
    ? averageEvery(d.detail, 60 / DETAIL_S).flatMap((v, i) => (v == null ? [] : [{ min: i + 0.5, value: v }]))
    : d.slots.map(s => ({ min: s.minute + SLOT / 2, value: s.bpm })));

/** A moment of the night in minutes after it started; a null value is a break in the line. */
export interface NightPoint { min: number; value: number | null }

/** The night's heart rate from the (one or two) days it lies in. */
export function nightHeart(days: GetHeartRateDayOutput[], night: Pick<SleepNightData, "start" | "end">): NightPoint[] {
    const start = Date.parse(night.start), length = (Date.parse(night.end) - start) / 60_000;
    const points = days.flatMap(d => readingsOf(d).map(r => ({ min: (toMs(d.date) - start) / 60_000 + r.min, value: r.value })))
        .filter(p => p.min >= 0 && p.min <= length).sort((a, b) => a.min - b.min);
    return points.flatMap((p, i) => (i && p.min - points[i - 1].min >= NIGHT_BREAK ? [{ min: p.min, value: null }, p] : [p]));
}

const average = (vs: number[]) => (vs.length ? vs.reduce((a, b) => a + b, 0) / vs.length : null);
const known = (points: NightPoint[]) => points.filter((p): p is { min: number; value: number } => p.value != null);

export const nightAverage = (points: NightPoint[]) => average(known(points).map(p => p.value));

/** The heart rate over every stretch of one stage together. */
export function stageHeart(points: NightPoint[], stages: SleepNightData["stages"], stage: SleepStageKind): number | null {
    const of = stages.filter(s => s.stage === stage);
    return average(known(points).filter(p => of.some(s => p.min >= s.startMin && p.min < s.endMin)).map(p => p.value));
}
