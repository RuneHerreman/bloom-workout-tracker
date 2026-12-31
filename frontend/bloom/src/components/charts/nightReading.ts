/** Readings this many minutes apart aren't joined: the line breaks there. */
export const NIGHT_BREAK = 15;

/** The reading nearest to a minute, wherever the line is drawn; null inside a break and outside the readings. */
export function nightReadingAt(points: readonly { min: number; value: number | null }[], min: number): { min: number; value: number } | null {
    let best: { min: number; value: number } | null = null;
    for (const p of points)
        if (p.value != null && Math.abs(p.min - min) <= NIGHT_BREAK / 2 && (!best || Math.abs(p.min - min) < Math.abs(best.min - min))) best = { min: p.min, value: p.value };
    return best;
}
