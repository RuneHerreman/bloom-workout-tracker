// Metres climbed and descended, the same as the server's Climb (Bloom.Application.Routes.Climb), which explains why.
// tests/Fixtures/run-with-hr.gpx is run through both, so change them together.

const SMOOTHING_M = 45;
const MIN_RISE_M = 3;
const MAX_RISE_M = 10;
const QUIET_M = 0.4;
const NOISY_M = 0.9;

export interface HeightAt { distanceM: number; eleM: number }

export function climb(points: HeightAt[]): { gainM: number; lossM: number } {
    if (points.length < 2) return { gainM: 0, lossM: 0 };
    const smooth: number[] = [];
    let sum = 0, squares = 0, from = 0, to = 0;
    for (const p of points) {
        while (to < points.length && points[to].distanceM <= p.distanceM + SMOOTHING_M) sum += points[to++].eleM;
        while (points[from].distanceM < p.distanceM - SMOOTHING_M) sum -= points[from++].eleM;
        const mean = sum / (to - from);
        smooth.push(mean);
        squares += (p.eleM - mean) ** 2;
    }
    const noise = Math.sqrt(squares / points.length);
    const least = MIN_RISE_M + (MAX_RISE_M - MIN_RISE_M) * Math.min(1, Math.max(0, (noise - QUIET_M) / (NOISY_M - QUIET_M)));
    return { gainM: rises(smooth, least), lossM: rises(smooth.map(h => -h), least) };
}

/** The rises of at least `least`, each from its lowest to its highest point. */
function rises(heights: number[], least: number): number {
    let total = 0, low = heights[0], high = low, rising = false;
    for (const h of heights) {
        if (rising) {
            if (h > high) high = h;
            else if (high - h >= least) { total += high - low; low = h; rising = false; }
        } else if (h < low) low = h;
        else if (h - low >= least) { high = h; rising = true; }
    }
    return rising ? total + high - low : total;
}
