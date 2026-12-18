import { useCallback, useEffect, useRef, useState } from "react";

const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Runs `frame` from `from` to `to` (a pair of numbers) with an ease-out; returns how to stop it. At once with reduced motion. */
function ease(from: [number, number], to: [number, number], ms: number, frame: (v: [number, number]) => void): () => void {
    if (reduced()) { frame(to); return () => {}; }
    const start = performance.now();
    let id = 0;
    const tick = (now: number) => {
        const k = Math.min(1, Math.max(0, (now - start) / ms));
        const e = 1 - (1 - k) ** 3;
        // The last frame is exactly `to`, so a window ends on whole points.
        frame(k === 1 ? to : [from[0] + (to[0] - from[0]) * e, from[1] + (to[1] - from[1]) * e]);
        if (k < 1) id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
}

/** A range (a chart's value scale) that eases to its new ends while `on`, and simply is them otherwise. */
export function useEasedRange(lo: number, hi: number, on: boolean): [number, number] {
    const [shown, setShown] = useState<[number, number]>([lo, hi]);
    const current = useRef<[number, number]>([lo, hi]);
    useEffect(() => {
        const set = (v: [number, number]) => { current.current = v; setShown(v); };
        if (!on) { set([lo, hi]); return; }
        return ease(current.current, [lo, hi], 180, set);
    }, [lo, hi, on]);
    return on ? shown : [lo, hi];
}

/** Moves a window from where it is to where it should be; `stop` when the user grabs it meanwhile. */
export function useGlide(onFrame: (v: [number, number]) => void) {
    const cancel = useRef<() => void>(() => {});
    const stop = useCallback(() => cancel.current(), []);
    useEffect(() => stop, [stop]);
    const glide = (from: [number, number], to: [number, number], ms = 220) => { stop(); cancel.current = ease(from, to, ms, onFrame); };
    return { glide, stop };
}
