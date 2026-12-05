/** Colour ramp of the density layer, shared by the canvas and the legend. Light and dark basemaps need different ends. */

export interface RampStop { at: number; rgb: [number, number, number]; alpha: number }

const LIGHT: RampStop[] = [
    { at: 0, rgb: [233, 118, 43], alpha: 0.55 },
    { at: 0.5, rgb: [214, 62, 40], alpha: 0.8 },
    { at: 1, rgb: [122, 16, 74], alpha: 0.95 },
];

const DARK: RampStop[] = [
    { at: 0, rgb: [233, 118, 43], alpha: 0.6 },
    { at: 0.5, rgb: [250, 176, 70], alpha: 0.85 },
    { at: 1, rgb: [255, 244, 196], alpha: 1 },
];

export const rampStops = (dark: boolean) => (dark ? DARK : LIGHT);

/** Passes over the same spot at which the colour tops out. */
export const SATURATION_PASSES = 10;

/** Alpha one pass adds to the accumulation canvas. */
export const PASS_ALPHA = 0.22;

function at(stops: RampStop[], t: number): { r: number; g: number; b: number; a: number } {
    const i = t >= 1 ? stops.length - 2 : stops.findIndex((s, k) => t >= s.at && t < stops[k + 1].at);
    const lo = stops[i], hi = stops[i + 1];
    const f = (t - lo.at) / (hi.at - lo.at);
    return {
        r: lo.rgb[0] + (hi.rgb[0] - lo.rgb[0]) * f,
        g: lo.rgb[1] + (hi.rgb[1] - lo.rgb[1]) * f,
        b: lo.rgb[2] + (hi.rgb[2] - lo.rgb[2]) * f,
        a: lo.alpha + (hi.alpha - lo.alpha) * f,
    };
}

/**
 * 256-entry lookup from accumulated alpha (0-255) to RGBA, packed as Uint8ClampedArray(1024).
 * Accumulated alpha after n passes is 1 - (1 - PASS_ALPHA)^n, so n is recovered and mapped on a log scale.
 */
export function buildLookup(dark: boolean): Uint8ClampedArray {
    const stops = rampStops(dark);
    const lut = new Uint8ClampedArray(256 * 4);
    for (let a = 0; a < 256; a++) {
        if (a < 10) continue; // anti-aliasing fringe
        const passes = Math.log(1 - Math.min(a, 254) / 255) / Math.log(1 - PASS_ALPHA);
        const t = Math.min(1, Math.log2(1 + Math.max(passes - 0.5, 0)) / Math.log2(1 + SATURATION_PASSES));
        const c = at(stops, t);
        const fade = Math.min(1, (a - 10) / 30); // soft edge instead of a hard cut
        lut.set([c.r, c.g, c.b, Math.round(c.a * fade * 255)], a * 4);
    }
    return lut;
}

export function legendGradient(dark: boolean): string {
    const stops = rampStops(dark).map(s => `rgb(${s.rgb.join(" ")} / ${s.alpha}) ${Math.round(s.at * 100)}%`);
    return `linear-gradient(to right, ${stops.join(", ")})`;
}
