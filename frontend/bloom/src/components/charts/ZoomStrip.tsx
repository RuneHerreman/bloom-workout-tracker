import { useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import type { ChartPoint } from "./TimeChart.tsx";
import type { ActivitySpan } from "./ActivityRow.tsx";
import { t } from "../../i18n/index.ts";
import { useGlide } from "./motion.ts";
import "./charts.css";

/**
 * The strip maps the whole range, not the zoomed chart above it, so it spans the card's full width (like the range
 * picker under it) instead of stopping at the chart's axis. A little inset keeps the grips off the edge.
 */
const PAD = { left: 8, right: 8 };
const HEIGHT = 40;

interface ZoomStripProps {
    points: ChartPoint[];
    /** The series drawn small in the strip (the chart's first). */
    valueKey: string;
    /** The shown window, as indexes into `points` (inclusive); fractions while it's dragged or gliding, so the chart moves with the pointer. */
    view: [number, number];
    onView: (view: [number, number]) => void;
    /** A point's name for the window's label ("06:35", "12 Mar"). */
    labelOf: (index: number) => string;
    /** The name of where a point ends, when that differs from the point's own ("24:00" for the slot from 23:55). */
    endLabelOf?: (index: number) => string;
    /** Sleep and sessions as small marks; tapping one zooms to it. In the points' `t` units. */
    activities?: ActivitySpan[];
    /** An arrow key moves a grip this many points (3 = 15 minutes on a day of 5-minute slots); the window is never narrower than `min`. */
    step?: number;
    min?: number;
}

type Grab = { part: "start" | "end" | "window"; x: number; view: [number, number] };

/**
 * The whole range in miniature under a zoomed chart, with the zoomed window on it between two grips (stock charts' and
 * ECharts' "data zoom"). Drag a grip to widen or narrow it, the window to move along, tap elsewhere to jump there, tap
 * a sleep or session mark to zoom to it. Every grip is a slider for the keyboard. A drag follows the pointer exactly and
 * settles on whole points when let go; a tap glides there.
 */
function ZoomStrip({ points, valueKey, view, onView, labelOf, endLabelOf = labelOf, activities, step = 1, min = 3 }: ZoomStripProps) {
    const box = useRef<HTMLDivElement>(null);
    const [width, setWidth] = useState(0);
    const grab = useRef<Grab | null>(null);
    const [active, setActive] = useState(false);

    useLayoutEffect(() => {
        const el = box.current;
        if (!el) return;
        const ro = new ResizeObserver(([e]) => setWidth(Math.floor(e.contentRect.width)));
        ro.observe(el);
        setWidth(Math.floor(el.getBoundingClientRect().width));
        return () => ro.disconnect();
    }, []);

    const n = points.length;
    const last = n - 1;
    const plotW = Math.max(1, width - PAD.left - PAD.right);
    const perPoint = plotW / Math.max(1, n);
    const xAt = (i: number) => PAD.left + i * perPoint;
    const indexAt = (clientX: number) => {
        const left = box.current?.getBoundingClientRect().left ?? 0;
        return Math.round((clientX - left - PAD.left) / perPoint);
    };
    const { glide, stop } = useGlide(onView);
    const clamp = (v: [number, number]): [number, number] => {
        let [a, b] = v;
        a = Math.max(0, Math.min(a, last)); b = Math.max(0, Math.min(b, last));
        if (b - a + 1 < min) { if (a + min - 1 <= last) b = a + min - 1; else a = Math.max(0, b - min + 1); }
        return [a, b];
    };
    const whole = (v: [number, number]): [number, number] => [Math.round(v[0]), Math.round(v[1])];
    const move = (v: [number, number], by: number): [number, number] => {
        const d = Math.max(-v[0], Math.min(last - v[1], by));
        return [v[0] + d, v[1] + d];
    };

    // The small line: the series scaled into the strip, gaps left open.
    const values = points.map(p => p.values[valueKey]);
    const present = values.filter((v): v is number => v != null);
    const lo = present.length ? Math.min(...present) : 0, hi = present.length ? Math.max(...present) : 1;
    const yOf = (v: number) => 6 + (1 - (v - lo) / (hi - lo || 1)) * (HEIGHT - 12);
    let path = "", broken = true;
    values.forEach((v, i) => {
        if (v == null) { broken = true; return; }
        path += `${broken ? "M" : "L"}${(xAt(i) + perPoint / 2).toFixed(1)},${yOf(v).toFixed(1)}`;
        broken = false;
    });
    const t0 = points[0]?.t ?? 0, tEnd = n ? points[last].t + (n > 1 ? points[1].t - points[0].t : 1) : 1;
    const indexOfT = (time: number) => ((time - t0) / (tEnd - t0 || 1)) * n;

    const x1 = xAt(view[0]), x2 = xAt(view[1] + 1);

    const onDown = (part: Grab["part"] | null) => (e: PointerEvent<HTMLElement | SVGElement>) => {
        e.stopPropagation();
        stop();
        if (part == null) {
            // Elsewhere on the strip: the window jumps to centre there, as wide as it was.
            const half = Math.floor((view[1] - view[0]) / 2);
            const c = indexAt(e.clientX);
            glide(view, clamp(whole(move([c - half, c - half + (view[1] - view[0])], 0))));
            return;
        }
        try { (e.currentTarget as Element).setPointerCapture?.(e.pointerId); } catch { /* a pointer the browser no longer tracks */ }
        grab.current = { part, x: e.clientX, view };
        setActive(true);
    };
    const onMove = (e: PointerEvent<HTMLElement | SVGElement>) => {
        const g = grab.current;
        if (!g) return;
        const by = (e.clientX - g.x) / perPoint;
        if (g.part === "window") onView(move(g.view, by));
        else if (g.part === "start") onView(clamp([Math.min(g.view[0] + by, g.view[1] - min + 1), g.view[1]]));
        else onView(clamp([g.view[0], Math.max(g.view[1] + by, g.view[0] + min - 1)]));
    };
    const onUp = () => {
        if (!grab.current) return;
        grab.current = null;
        setActive(false);
        glide(view, clamp(whole(view)), 120);
    };

    const keys = (part: "start" | "end") => (e: KeyboardEvent) => {
        const by = (e.shiftKey ? 4 : 1) * step * (e.key === "ArrowLeft" || e.key === "ArrowDown" ? -1 : e.key === "ArrowRight" || e.key === "ArrowUp" ? 1 : 0);
        if (!by) return;
        e.preventDefault();
        stop();
        const [a, b] = whole(view);
        onView(part === "start" ? clamp([Math.min(a + by, b - min + 1), b]) : clamp([a, Math.max(b + by, a + min - 1)]));
    };

    return (
        <div className={`ui-zoomstrip${active ? " is-active" : ""}`}>
            <div ref={box} className="ui-zoomstrip-track" style={{ height: HEIGHT }} onPointerDown={onDown(null)}>
                {width > 0 && (
                    <svg width={width} height={HEIGHT} aria-hidden>
                        <rect x={0} y={0} width={width} height={HEIGHT} rx={8} className="ui-zoomstrip-bg" />
                        <path d={path} className="ui-zoomstrip-line" />
                        {activities?.map(a => {
                            const s = Math.max(0, indexOfT(a.start)), en = Math.min(n, indexOfT(a.end));
                            if (en <= s) return null;
                            return (
                                <rect key={a.key} x={xAt(s)} y={HEIGHT - 5} width={Math.max(2, (en - s) * perPoint)} height={3} rx={1.5}
                                    className={`ui-zoomstrip-mark ${a.kind}`}
                                    onPointerDown={e => { e.stopPropagation(); glide(view, clamp([Math.floor(s), Math.ceil(en) - 1])); }} />
                            );
                        })}
                        <rect x={0} y={0} width={Math.max(0, x1)} height={HEIGHT} className="ui-zoomstrip-veil" />
                        <rect x={x2} y={0} width={Math.max(0, width - x2)} height={HEIGHT} className="ui-zoomstrip-veil" />
                    </svg>
                )}
                {width > 0 && (
                    <>
                        <div className="ui-zoomstrip-window" style={{ left: x1, width: Math.max(4, x2 - x1) }}
                            onPointerDown={onDown("window")} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} />
                        {(["start", "end"] as const).map(part => (
                            <div key={part} className={`ui-zoomstrip-grip ${part}`} style={{ left: part === "start" ? x1 : x2 }}
                                role="slider" tabIndex={0}
                                aria-label={part === "start" ? t("Zoom start") : t("Zoom end")}
                                aria-valuemin={0} aria-valuemax={last} aria-valuenow={Math.round(part === "start" ? view[0] : view[1])}
                                aria-valuetext={part === "start" ? labelOf(Math.round(view[0])) : endLabelOf(Math.round(view[1]))}
                                onKeyDown={keys(part)}
                                onPointerDown={onDown(part)} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
                                <span className="ui-zoomstrip-knob" aria-hidden />
                            </div>
                        ))}
                    </>
                )}
            </div>
            {/* The chart's own axis shows the window's times; this only follows a drag, over the window. */}
            {active && (
                <p className="ui-zoomstrip-label" style={{ left: Math.min(Math.max((x1 + x2) / 2, 48), width - 48) }}>
                    {labelOf(Math.round(view[0]))} – {endLabelOf(Math.round(view[1]))}
                </p>
            )}
        </div>
    );
}

export default ZoomStrip;
