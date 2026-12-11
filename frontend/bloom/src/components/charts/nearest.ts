interface HasValues {
    values: Record<string, number | null>;
}

/** Whether a point has a reading for at least one of the shown series. */
export function hasData(point: HasValues, keys: string[]): boolean {
    return keys.some(k => point.values[k] != null);
}

/**
 * The index of the point with data (for any of `keys`) whose x is closest to `x`, or null when no point has data.
 * Empty buckets are never returned, so hovering a gap lands on the nearest day that has a value. Ties go left.
 */
export function nearestWithData(points: HasValues[], xOf: (index: number) => number, x: number, keys: string[]): number | null {
    let best: number | null = null, dist = Infinity;
    points.forEach((p, i) => {
        if (!hasData(p, keys)) return;
        const d = Math.abs(xOf(i) - x);
        if (d < dist) { dist = d; best = i; }
    });
    return best;
}

/**
 * The next point with data from `from` in a direction (-1 or +1), for arrow keys. From nothing selected it starts at the
 * matching end. Stays put (returns `from`) at the end of the data.
 */
export function stepWithData(points: HasValues[], from: number | null, direction: -1 | 1, keys: string[]): number | null {
    let i = from == null ? (direction > 0 ? -1 : points.length) : from;
    for (i += direction; i >= 0 && i < points.length; i += direction) if (hasData(points[i], keys)) return i;
    return from != null && points[from] && hasData(points[from], keys) ? from : null;
}
