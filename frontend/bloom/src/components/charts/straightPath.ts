type XY = readonly [number, number];

/** Straight lines from reading to reading: a graph shows what was measured, not a bend drawn in between. */
export function straightPath(p: readonly XY[]): string {
    return p.length ? `M${p.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join("L")}` : "";
}
