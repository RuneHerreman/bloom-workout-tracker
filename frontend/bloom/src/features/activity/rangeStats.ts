// Pure maths for a selected stretch of an activity (#50): a sample range in, its stats out.

import type { Series, Streams } from "./activityData.ts";
import { climb } from "../../utils/climb.ts";

/** A stretch of the activity as sample indices, inclusive, `start < end`. Same index = same moment in every stream. */
export interface Range {
    start: number;
    end: number;
}

export interface RangeStats {
    distanceM: number;
    /** Elapsed seconds over the stretch; null without a clock. */
    seconds: number | null;
    /** Average speed over the stretch; null without a clock or when no time passed. */
    avgSpeedMps: number | null;
    avgHr: number | null;
    maxHr: number | null;
    gainM: number | null;
    lossM: number | null;
}

/** Orders and clamps two indices into a range inside `count` samples; null when it covers fewer than two samples. */
export function toRange(a: number, b: number, count: number): Range | null {
    const start = Math.max(0, Math.min(a, b));
    const end = Math.min(count - 1, Math.max(a, b));
    return end > start ? { start, end } : null;
}

export const sameRange = (a: Range | null, b: Range | null) => a === b || (!!a && !!b && a.start === b.start && a.end === b.end);

/** Total climbing and descending of a stretch, worked out as for the whole activity. */
export function elevationChange(distanceM: number[], ele: Series, start: number, end: number): { gainM: number; lossM: number } | null {
    const heights = [];
    for (let i = start; i <= end; i++) {
        const eleM = ele[i];
        if (eleM != null) heights.push({ distanceM: distanceM[i], eleM });
    }
    return heights.length >= 2 ? climb(heights) : null;
}

export function rangeStats(s: Streams, range: Range): RangeStats {
    const { start, end } = range;
    const distanceM = s.distanceM[end] - s.distanceM[start];
    const seconds = s.timeS ? s.timeS[end] - s.timeS[start] : null;
    const hrs = s.hr ? s.hr.slice(start, end + 1).filter((v): v is number => v != null) : [];
    const ele = s.eleM ? elevationChange(s.distanceM, s.eleM, start, end) : null;
    return {
        distanceM,
        seconds,
        avgSpeedMps: seconds != null && seconds > 0 ? distanceM / seconds : null,
        avgHr: hrs.length ? hrs.reduce((a, b) => a + b, 0) / hrs.length : null,
        maxHr: hrs.length ? Math.max(...hrs) : null,
        gainM: ele?.gainM ?? null,
        lossM: ele?.lossM ?? null,
    };
}
