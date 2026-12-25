type XY = readonly [x: number, y: number];
const at = ([x, y]: XY) => `${x.toFixed(1)},${y.toFixed(1)}`;

/**
 * A smooth path through points in x order that never rises above or dips below the two readings it connects (monotone
 * cubic, Steffen 1990): the line looks calm without inventing a peak nobody logged.
 */
export function smoothPath(p: readonly XY[]): string {
    const n = p.length;
    if (n === 0) return "";
    if (n < 3) return `M${p.map(at).join("L")}`;
    const h: number[] = [], slope: number[] = [];
    for (let i = 0; i < n - 1; i++) { h[i] = p[i + 1][0] - p[i][0] || 1e-6; slope[i] = (p[i + 1][1] - p[i][1]) / h[i]; }
    const m: number[] = [];
    for (let i = 1; i < n - 1; i++) {
        const a = slope[i - 1], b = slope[i], mean = (a * h[i] + b * h[i - 1]) / (h[i - 1] + h[i]);
        m[i] = (Math.sign(a) + Math.sign(b)) * Math.min(Math.abs(a), Math.abs(b), Math.abs(mean) / 2);
    }
    // The ends lean into their one neighbour, without turning back or overshooting it.
    const end = (s: number, next: number) => { const e = (3 * s - next) / 2; return e * s <= 0 ? 0 : Math.abs(e) > 3 * Math.abs(s) ? 3 * s : e; };
    m[0] = end(slope[0], m[1]);
    m[n - 1] = end(slope[n - 2], m[n - 2]);
    let d = `M${at(p[0])}`;
    for (let i = 0; i < n - 1; i++) {
        const [x, y] = p[i], [x2, y2] = p[i + 1], k = h[i] / 3;
        d += `C${at([x + k, y + m[i] * k])} ${at([x2 - k, y2 - m[i + 1] * k])} ${at([x2, y2])}`;
    }
    return d;
}
