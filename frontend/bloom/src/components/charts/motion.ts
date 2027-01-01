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

export interface ChartScale { x: [number, number]; y: [number, number] }
interface Drawn<R> { rows: R[]; scale: ChartScale; /** On its way from the last picture: clip what falls outside. */ moving: boolean }

type Value = number | [number, number];
const isPair = (v: unknown): v is [number, number] => Array.isArray(v) && v.length === 2;
const between = (a: number, b: number, k: number) => a + (b - a) * k;
const mix = (a: Value, b: Value, k: number): Value => isPair(a) && isPair(b) ? [between(a[0], b[0], k), between(a[1], b[1], k)]
    : typeof a === "number" && typeof b === "number" ? between(a, b, k) : b;

/** What a line stood at in `rows` at `at`, between its points if need be. */
function valueAt(points: { at: number; v: Value }[], at: number): Value {
    const next = points.findIndex(p => p.at >= at);
    if (next === 0) return points[0].v;
    if (next === -1) return points[points.length - 1].v;
    const a = points[next - 1], b = points[next];
    return mix(a.v, b.v, b.at === a.at ? 1 : (at - a.at) / (b.at - a.at));
}

/** The picture `k` of the way from one chart to the next: each new point leaves from where the old line stood above it. */
export function chartBetween<R extends object>(from: Drawn<R>, rows: R[], scale: ChartScale, x: keyof R, k: number): Drawn<R> {
    const at = (r: R) => r[x] as number, old = new Map<keyof R, { at: number; v: Value }[]>();
    for (const r of from.rows) for (const key of Object.keys(r) as (keyof R)[]) {
        const v: unknown = r[key];
        if (key !== x && (typeof v === "number" || isPair(v))) old.set(key, [...(old.get(key) ?? []), { at: at(r), v }]);
    }
    const moved = rows.map(r => {
        const row = { ...r };
        for (const key of Object.keys(r) as (keyof R)[]) {
            const v: unknown = r[key];
            if (key === x || (typeof v !== "number" && !isPair(v))) continue;
            const points = old.get(key);
            // A band that wasn't there yet opens from its middle.
            const start = points ? valueAt(points, at(r)) : isPair(v) ? [(v[0] + v[1]) / 2, (v[0] + v[1]) / 2] as Value : v;
            row[key] = mix(start, v, k) as R[keyof R];
        }
        return row;
    });
    const first = rows.length ? at(rows[0]) : Infinity, last = rows.length ? at(rows[rows.length - 1]) : -Infinity;
    return {
        // What falls outside the new range slides off instead of vanishing.
        rows: [...from.rows.filter(r => at(r) < first), ...moved, ...from.rows.filter(r => at(r) > last)],
        scale: { x: mix(from.scale.x, scale.x, k) as [number, number], y: mix(from.scale.y, scale.y, k) as [number, number] },
        moving: true,
    };
}

/** A chart's points and scales: there at once the first time, easing from the last picture to the new one after that. `x`: the key along the bottom. */
export function useEasedChart<R extends object>(rows: R[], scale: ChartScale, x: keyof R): Drawn<R> {
    const key = JSON.stringify([rows, scale]);
    const [drawn, setDrawn] = useState<Drawn<R>>({ rows, scale, moving: false });
    const current = useRef({ key, drawn });
    useEffect(() => {
        if (current.current.key === key) return;
        const from = current.current.drawn;
        return ease([0, 0], [1, 1], 280, ([k]) => {
            const next = k === 1 ? { rows, scale, moving: false } : chartBetween(from, rows, scale, x, k);
            current.current = { key: k === 1 ? key : "", drawn: next };
            setDrawn(next);
        });
        // The key says when the rows and scales mean something new.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [key]);
    return drawn;
}
