// Which moment of a recorded workout each set peaked at: effort peaks found in the heart-rate trace, assigned to the
// sets in the order they were logged. Only a guess until you confirm it on the chart.

export interface HrPoint { second: number; bpm: number }
export interface SetRef { exerciseOrder: number; setOrder: number }
export interface SetPeak extends SetRef { second: number }

/** A peak must rise this much above the lowest point in the minute and a half before it. */
const MIN_RISE = 6;
/** Two peaks this close (seconds) are one effort. */
const MIN_GAP = 45;
const LOOK_BACK = 90;

/** The effort peaks of a trace, highest rise first cut to `count`, then in time order. */
export function detectPeaks(points: HrPoint[], count: number): number[] {
    if (count <= 0 || points.length < 3) return [];
    // A light three-point smoothing, so one noisy reading isn't a peak.
    const v = points.map((_, i) => {
        const w = points.slice(Math.max(0, i - 1), i + 2);
        return w.reduce((s, p) => s + p.bpm, 0) / w.length;
    });
    const candidates: { second: number; rise: number }[] = [];
    points.forEach((p, i) => {
        const near = points.map((q, j) => ({ q, j })).filter(({ q }) => Math.abs(q.second - p.second) <= MIN_GAP);
        if (near.some(({ j }) => v[j] > v[i] || (v[j] === v[i] && j < i))) return;
        const before = points.map((q, j) => ({ q, j })).filter(({ q }) => q.second < p.second && q.second >= p.second - LOOK_BACK);
        const low = before.length ? Math.min(...before.map(({ j }) => v[j])) : v[i];
        if (v[i] - low >= MIN_RISE) candidates.push({ second: p.second, rise: v[i] - low });
    });
    return candidates.sort((a, b) => b.rise - a.rise).slice(0, count).map(c => c.second).sort((a, b) => a - b);
}

/** The sets in logged order, each with a peak while there are peaks left. */
export function assignInOrder(sets: SetRef[], peaks: number[]): SetPeak[] {
    return sets.slice(0, peaks.length).map((s, i) => ({ ...s, second: peaks[i] }));
}

/** The highest reading within 20 seconds of a moment: a set's peak heart rate. */
export function bpmNear(points: HrPoint[], second: number): number | null {
    const near = points.filter(p => Math.abs(p.second - second) <= 20);
    return near.length ? Math.max(...near.map(p => p.bpm)) : null;
}

/** The point closest to a moment. */
export function indexNear(points: HrPoint[], second: number): number {
    let best = 0;
    points.forEach((p, i) => { if (Math.abs(p.second - second) < Math.abs(points[best].second - second)) best = i; });
    return best;
}
