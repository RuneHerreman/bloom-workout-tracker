import type { XY } from "./straightPath.ts";

/**
 * A smooth line through every point (a monotone cubic): between two readings it never goes above the higher or below the
 * lower one, so no peak or dip is drawn that wasn't measured, and none is flattened. `x` runs one way, up or down.
 */
export function smoothPath(p: readonly XY[]): string {
    if (!p.length) return "";
    const at = ([x, y]: XY) => `${x.toFixed(1)},${y.toFixed(1)}`;
    const slopes = p.slice(1).map(([x, y], i) => (x === p[i][0] ? 0 : (y - p[i][1]) / (x - p[i][0])));
    // Flat at a peak or a dip; elsewhere the harmonic mean of both sides, which can't overshoot either.
    const bend = p.map((_, i) => {
        const before = slopes[i - 1] ?? slopes[i] ?? 0, after = slopes[i] ?? before;
        return before * after <= 0 ? 0 : (2 * before * after) / (before + after);
    });
    return `M${at(p[0])}${p.slice(1).map(([x, y], i) => {
        const [x0, y0] = p[i], third = (x - x0) / 3;
        return `C${at([x0 + third, y0 + bend[i] * third])} ${at([x - third, y - bend[i + 1] * third])} ${at([x, y])}`;
    }).join("")}`;
}
