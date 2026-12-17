import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from "react";
import { nearestIndex, type Series } from "../activityData.ts";
import ChartReadout from "../../../components/ui/ChartReadout.tsx";
import { toRange, type Range } from "../rangeStats.ts";
import {t} from "../../../i18n/index.ts";

/** A horizontal stripe behind the line, between two values of the chart's unit (null = open ended). */
export interface ChartBand {
    from: number | null;
    to: number | null;
    /** CSS colour, e.g. `var(--zone-2)`. */
    color: string;
}

export interface ChartSpec {
    key: string;
    title: string;
    /** Unit shown after the value in the header. */
    unit: string;
    /** CSS colour (a custom property from activity.css). */
    color: string;
    values: Series;
    /** A second activity on the same x values (#54): dashed, on the same y axis. */
    overlay?: Series;
    format: (v: number) => string;
    /** The same value in a second unit, shown after the hovered one ("12.6 km/h" next to a pace). */
    also?: (v: number) => string;
    /** Axis tick label; defaults to `format`. */
    formatAxis?: (v: number) => string;
    /** Draw as a filled area (elevation). */
    area?: boolean;
    /** Larger values at the bottom (pace: faster is higher). */
    invert?: boolean;
    /** Trim spikes: use this percentile range for the y domain instead of min/max. */
    trim?: boolean;
    /** What the header shows while nothing is hovered. */
    summary?: string;
    /** Ranges that colour the line itself (heart-rate zones): the line takes the colour of the range it is in. */
    bands?: ChartBand[];
}

interface Props {
    spec: ChartSpec;
    /** x value of every sample (km or seconds), sorted. */
    xs: number[];
    xDomain: [number, number];
    xTicks: number[];
    formatX: (v: number) => string;
    xLabel: string;
    cursor: number | null;
    /** The clock time at the cursor ("08:14"), shown with the hovered value. */
    at?: string | null;
    onCursor: (index: number | null) => void;
    /** Elevation profile drawn faintly behind the line (not for the elevation chart itself). */
    backdrop?: Series | null;
    /** Only the bottom chart carries x axis labels. */
    showXAxis: boolean;
    /** The selected stretch (#50), shaded on every chart. */
    selection: Range | null;
    /** Dragging across the plot reports the stretch it covers; left out, there is nothing to select. */
    onSelect?: (range: Range) => void;
}

/** Mouse: how far to move before a press becomes a drag. Touch: how long to hold before a drag starts. */
const DRAG_PX = 4;
const LONG_PRESS_MS = 350;
const LONG_PRESS_SLOP_PX = 10;

interface Drag {
    anchor: number;
    x: number;
    y: number;
    touch: boolean;
    active: boolean;
    timer?: ReturnType<typeof setTimeout>;
}

const M = { left: 44, right: 10, top: 8, bottom: 6 };
const PLOT_H = 84;
const AXIS_H = 20;

function useWidth() {
    const ref = useRef<HTMLDivElement>(null);
    const [width, setWidth] = useState(0);
    useLayoutEffect(() => {
        if (ref.current) setWidth(ref.current.clientWidth);
    }, []);
    useEffect(() => {
        const el = ref.current;
        if (!el) return;
        const ro = new ResizeObserver(() => setWidth(el.clientWidth));
        ro.observe(el);
        return () => ro.disconnect();
    }, []);
    return [ref, width] as const;
}

function percentile(sorted: number[], p: number) {
    return sorted[Math.min(sorted.length - 1, Math.max(0, Math.round(p * (sorted.length - 1))))];
}

/** Domain padded a little, so the line never touches the edges. */
function yDomain(values: Series, trim: boolean): [number, number] {
    const v = values.filter((x): x is number => x != null).sort((a, b) => a - b);
    let lo = trim ? percentile(v, 0.02) : v[0];
    let hi = trim ? percentile(v, 0.98) : v[v.length - 1];
    if (hi - lo < 1e-6) { lo -= 1; hi += 1; }
    const pad = (hi - lo) * 0.1;
    return [lo - pad, hi + pad];
}

function segments(points: (readonly [number, number] | null)[]): string {
    let d = "", pen = false;
    for (const p of points) {
        if (!p) { pen = false; continue; }
        d += `${pen ? "L" : "M"}${p[0].toFixed(1)} ${p[1].toFixed(1)}`;
        pen = true;
    }
    return d;
}

/**
 * One chart of the stack. All charts share the x axis and one cursor index (state lives in the page):
 * moving over any of them reports the sample under the pointer, and every chart draws the cursor
 * at that sample. Charts are drawn as SVG so the cursor can sit exactly on the sample.
 */
function StackedChart({ spec, xs, xDomain, xTicks, formatX, xLabel, cursor, at, onCursor, backdrop, showXAxis, selection, onSelect }: Props) {
    const [ref, width] = useWidth();
    const height = M.top + PLOT_H + M.bottom + (showXAxis ? AXIS_H : 0);
    const plotW = Math.max(0, width - M.left - M.right);

    const gradientId = `chart-${useId().replace(/:/g, "")}`;
    const geometry = useMemo(() => {
        const [x0, x1] = xDomain;
        const px = (x: number) => M.left + ((x - x0) / (x1 - x0 || 1)) * plotW;
        const [lo, hi] = yDomain(spec.overlay ? [...spec.values, ...spec.overlay] : spec.values, !!spec.trim);
        const frac = (v: number) => Math.min(1, Math.max(0, (v - lo) / (hi - lo)));
        const py = (v: number) => M.top + (spec.invert ? frac(v) : 1 - frac(v)) * PLOT_H;
        const pts = spec.values.map((v, i) => (v == null ? null : ([px(xs[i]), py(v)] as const)));
        const line = segments(pts);
        const other = spec.overlay ? segments(spec.overlay.map((v, i) => (v == null ? null : ([px(xs[i]), py(v)] as const)))) : "";
        let area = "";
        if (spec.area) {
            let run: (readonly [number, number])[] = [];
            const flush = () => {
                if (run.length > 1) {
                    area += `M${run[0][0].toFixed(1)} ${M.top + PLOT_H}` + run.map(p => `L${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join("")
                        + `L${run[run.length - 1][0].toFixed(1)} ${M.top + PLOT_H}Z`;
                }
                run = [];
            };
            for (const p of pts) { if (p) run.push(p); else flush(); }
            flush();
        }
        let back = "";
        if (backdrop) {
            const [blo, bhi] = yDomain(backdrop, false);
            const bpts = backdrop.map((v, i) => (v == null ? null : [px(xs[i]), M.top + PLOT_H - ((v - blo) / (bhi - blo)) * PLOT_H * 0.55] as const)).filter(p => p);
            if (bpts.length > 1) {
                back = `M${bpts[0]![0].toFixed(1)} ${M.top + PLOT_H}` + bpts.map(p => `L${p![0].toFixed(1)} ${p![1].toFixed(1)}`).join("")
                    + `L${bpts[bpts.length - 1]![0].toFixed(1)} ${M.top + PLOT_H}Z`;
            }
        }
        // A vertical gradient with hard stops at the bounds: each stretch of the line is drawn in the colour of its range.
        const offset = (v: number) => Math.min(1, Math.max(0, (py(v) - M.top) / PLOT_H));
        const bandStops = (spec.bands ?? []).flatMap(b => {
            const top = Math.min(hi, b.to ?? hi), bottom = Math.max(lo, b.from ?? lo);
            if (top <= bottom) return [];
            const [a, z] = [offset(top), offset(bottom)].sort((m, n) => m - n);
            return [{ offset: a, color: b.color }, { offset: z, color: b.color }];
        }).sort((m, n) => m.offset - n.offset);
        const yTicks = [lo + (hi - lo) * 0.1, (lo + hi) / 2, hi - (hi - lo) * 0.1].map(v => ({ v, y: py(v) }));
        return { px, py, line, other, area, back, yTicks, bandStops };
    }, [spec, xs, xDomain, plotW, backdrop]);

    const pointAt = (clientX: number, el: Element) => {
        const rect = el.getBoundingClientRect();
        const f = (clientX - rect.left - M.left) / (plotW || 1);
        const x = xDomain[0] + Math.min(1, Math.max(0, f)) * (xDomain[1] - xDomain[0]);
        return nearestIndex(xs, x);
    };
    const drag = useRef<Drag | null>(null);
    const surface = useRef<SVGSVGElement>(null);
    const endDrag = () => {
        clearTimeout(drag.current?.timer);
        drag.current = null;
    };
    useEffect(() => () => clearTimeout(drag.current?.timer), []);
    // Once a long press has started a selection the finger must not scroll the page. React's touch
    // handlers are passive, so this one is attached by hand.
    useEffect(() => {
        const el = surface.current;
        if (!el) return;
        const stop = (e: TouchEvent) => { if (drag.current?.active && e.cancelable) e.preventDefault(); };
        const noMenu = (e: Event) => { if (drag.current?.touch) e.preventDefault(); };
        el.addEventListener("touchmove", stop, { passive: false });
        el.addEventListener("contextmenu", noMenu);
        return () => { el.removeEventListener("touchmove", stop); el.removeEventListener("contextmenu", noMenu); };
    }, [width]);

    const onDown = (e: PointerEvent<SVGSVGElement>) => {
        const idx = pointAt(e.clientX, e.currentTarget);
        onCursor(idx);
        if (e.pointerType === "mouse" && e.button !== 0) return;
        const d: Drag = { anchor: idx, x: e.clientX, y: e.clientY, touch: e.pointerType !== "mouse", active: false };
        if (d.touch) {
            d.timer = setTimeout(() => { d.active = true; navigator.vibrate?.(10); }, LONG_PRESS_MS);
        } else {
            e.currentTarget.setPointerCapture?.(e.pointerId);
        }
        drag.current = d;
    };
    const onMove = (e: PointerEvent<SVGSVGElement>) => {
        const idx = pointAt(e.clientX, e.currentTarget);
        const d = drag.current;
        if (d && !d.active) {
            if (d.touch) {
                // Moved before the long press fired: the user is scrolling, not selecting.
                if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > LONG_PRESS_SLOP_PX) endDrag();
            } else if (Math.abs(e.clientX - d.x) > DRAG_PX) {
                d.active = true;
            }
        }
        onCursor(idx);
        if (drag.current?.active) {
            const r = toRange(drag.current.anchor, idx, xs.length);
            if (r) onSelect?.(r);
        }
    };
    const onUp = (e: PointerEvent<SVGSVGElement>) => {
        try { e.currentTarget.releasePointerCapture?.(e.pointerId); } catch { /* the pointer is already gone */ }
        endDrag();
    };
    // A finger lifted off the chart keeps the cursor where it was; a mouse leaving clears it.
    const onLeave = (e: PointerEvent<SVGSVGElement>) => { if (e.pointerType === "mouse" && !drag.current?.active) onCursor(null); };
    const onKey = (e: KeyboardEvent) => {
        const step = e.shiftKey ? 10 : 1;
        const at = cursor ?? 0;
        let next: number | null | undefined;
        if (e.key === "ArrowRight") next = Math.min(xs.length - 1, at + step);
        else if (e.key === "ArrowLeft") next = Math.max(0, at - step);
        else if (e.key === "Home") next = 0;
        else if (e.key === "End") next = xs.length - 1;
        else if (e.key === "Escape") next = null;
        if (next === undefined) return;
        e.preventDefault();
        onCursor(next);
    };

    const cv = cursor != null ? spec.values[cursor] : null;
    /** The colour of the range a value falls in, for the cursor's dot. */
    const bandAt = (v: number) => spec.bands?.find(b => (b.from == null || v >= b.from) && (b.to == null || v < b.to))?.color;
    const ov = cursor != null ? spec.overlay?.[cursor] : null;
    const unit = spec.also && cv != null ? `${spec.unit} · ${spec.also(cv)}` : spec.unit;
    const cx = cursor != null && width > 0 ? geometry.px(xs[cursor]) : null;

    return (
        <section className="activity-chart" data-chart={spec.key} style={{ "--chart-color": spec.color } as CSSProperties}>
            <div data-testid={`${spec.key}-value`} aria-live="off">
                <ChartReadout compact
                    rest={{ label: spec.title, value: spec.summary ?? "" }}
                    hovered={cursor != null ? { label: at ? `${spec.title} · ${at}` : spec.title, value: cv != null ? spec.format(cv) : t("no reading"), unit: cv == null ? undefined : ov != null && spec.key !== "gap" ? `${unit} · vs ${spec.format(ov)}` : unit } : null} />
            </div>
            <div
                ref={ref}
                className="activity-chart-frame"
                role="group"
                tabIndex={0}
                aria-label={[t("{title} by {xLabel}. Left and right arrow keys move the cursor on every chart.", { title: spec.title, xLabel }), onSelect ? t("Drag across the chart to select a stretch; Escape clears it.") : ""].filter(Boolean).join(" ")}
                onKeyDown={onKey}
            >
                {width > 0 && (
                    <svg
                        className="activity-chart-surface"
                        width={width}
                        height={height}
                        aria-hidden="true"
                        ref={surface}
                        onPointerMove={onMove}
                        onPointerDown={onDown}
                        onPointerUp={onUp}
                        onPointerCancel={onUp}
                        onPointerLeave={onLeave}
                    >
                        {geometry.bandStops.length > 0 && (
                            <defs>
                                <linearGradient id={gradientId} gradientUnits="userSpaceOnUse" x1={0} x2={0} y1={M.top} y2={M.top + PLOT_H}>
                                    {geometry.bandStops.map((st, i) => <stop key={i} offset={st.offset} style={{ stopColor: st.color }} />)}
                                </linearGradient>
                            </defs>
                        )}
                        {selection && (
                            <rect
                                className="activity-selection"
                                x={geometry.px(xs[selection.start])}
                                width={Math.max(1, geometry.px(xs[selection.end]) - geometry.px(xs[selection.start]))}
                                y={M.top}
                                height={PLOT_H}
                            />
                        )}
                        {geometry.yTicks.map(entry => (
                            <g key={entry.v}>
                                <line className="activity-grid" x1={M.left} x2={width - M.right} y1={entry.y} y2={entry.y} />
                                <text className="activity-tick" x={M.left - 6} y={entry.y} textAnchor="end" dominantBaseline="middle">
                                    {(spec.formatAxis ?? spec.format)(entry.v)}
                                </text>
                            </g>
                        ))}
                        {xTicks.map(entry => (
                            <g key={entry}>
                                <line className="activity-grid activity-grid-x" x1={geometry.px(entry)} x2={geometry.px(entry)} y1={M.top} y2={M.top + PLOT_H} />
                                {showXAxis && (
                                    <text className="activity-tick" x={geometry.px(entry)} y={M.top + PLOT_H + 14} textAnchor="middle">{formatX(entry)}</text>
                                )}
                            </g>
                        ))}
                        {geometry.back && <path className="activity-backdrop" d={geometry.back} />}
                        {geometry.area && <path className="activity-area" d={geometry.area} />}
                        <path className="activity-line" d={geometry.line} style={geometry.bandStops.length ? { stroke: `url(#${gradientId})`, strokeWidth: 2.25 } : undefined} />
                        {geometry.other && <path className="activity-line-other" d={geometry.other} />}
                        {cx != null && (
                            <g className="activity-cursor" data-x={cx.toFixed(1)}>
                                <line x1={cx} x2={cx} y1={M.top} y2={M.top + PLOT_H} />
                                {cv != null && <circle cx={cx} cy={geometry.py(cv)} r={4} style={bandAt(cv) ? { fill: bandAt(cv) } : undefined} />}
                            </g>
                        )}
                    </svg>
                )}
            </div>
        </section>
    );
}

export default StackedChart;
