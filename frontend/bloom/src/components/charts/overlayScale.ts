/** A swing smaller than this part of the value itself is noise: it stays a ripple instead of filling the plot. */
const LEAST = 0.02;

/** The scale of a line behind a chart: what it runs between, but never so close up that next to nothing looks like a cliff. */
export function overlayScale(values: number[]): [lo: number, hi: number] {
    if (!values.length) return [0, 1];
    const lo = Math.min(...values), hi = Math.max(...values), middle = (lo + hi) / 2;
    const least = Math.abs(middle) * LEAST || 1;
    return hi - lo >= least ? [lo, hi] : [middle - least / 2, middle + least / 2];
}
