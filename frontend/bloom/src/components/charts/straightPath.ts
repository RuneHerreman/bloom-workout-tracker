export type XY = readonly [number, number];

/** Straight lines from reading to reading. A dense signal (heart rate) takes `smoothPath` instead. */
export function straightPath(p: readonly XY[]): string {
    return p.length ? `M${p.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join("L")}` : "";
}
