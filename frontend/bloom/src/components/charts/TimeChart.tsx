import { useCallback, useEffect, useEffectEvent, useId, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { clockLabel, clockScale, compactNumber, dateTickLabel, dateTicks, niceScale, placeLabels, tickStep, weightLabel } from "./axis.ts";
import { smoothPath } from "./smoothPath.ts";
import { straightPath } from "./straightPath.ts";
import { useEasedRange } from "./motion.ts";
import { overlayScale } from "./overlayScale.ts";
import { chartFrame, rem, useChartBox } from "./chartBox.ts";
import { nearestWithData, stepWithData } from "./nearest.ts";
import { RotateCcw } from "../icons/index.tsx";
import Button from "../ui/Button.tsx";
import { locale, t as tr } from "../../i18n/index.ts";
import ActivityRow, { type ActivitySpan } from "./ActivityRow.tsx";
import { placeIcons } from "./activityIcons.ts";
import "./charts.css";

export interface ChartSeries {
    key: string;
    label: string;
    kind: "line" | "bars" | "dots";
    color: string;
    /** Bars below zero (a deficit) take this colour. */
    negativeColor?: string;
    /** Bars with the same stack id sit on top of each other (macros). */
    stack?: string;
    /** A ~10% wash under a line. */
    area?: boolean;
    /** Raw readings behind a trend: small open dots. */
    quiet?: boolean;
    /** A line without a dot per reading: the marks on it (records) are the story. */
    plain?: boolean;
    /** A dashed line (a projection). */
    dashed?: boolean;
    /** A missing value breaks the line instead of being drawn across; a number: only more than so many in a row. */
    gaps?: boolean | number;
    /** Colour a line by value: `colors[i]` up to `bounds[i]` (inclusive), the last colour above the highest bound. */
    zones?: { bounds: number[]; colors: string[] };
    /** A dense signal (heart rate): a smooth line through every reading instead of straight pieces. */
    smooth?: boolean;
    /** The keys of the low and high values a wash is drawn between. */
    band?: [low: string, high: string];
    /** Bars on their own quiet scale behind everything (daily load under fitness and fatigue): up to 60% of the
     *  plot's height, left out of the value axis. The page's readout carries their numbers. */
    behind?: boolean;
}

export interface ChartPoint {
    /** Start of the point's bucket (ms). */
    t: number;
    values: Record<string, number | null>;
}

/** A second metric behind the chart: a grey line on a scale of its own, without numbers (the page's readout has them). */
export interface ChartOverlay {
    label: string;
    /** In the chart's own `t`; a null breaks the line. */
    points: { t: number; value: number | null }[];
}

/** Where the level changed: the average before and after as one stepped line. Moments in the chart's own `t`. */
export interface ChartStep { at: number; from: number; to: number; before: number; after: number }

interface TimeChartProps {
    points: ChartPoint[];
    /** Length of one bucket (ms): a day, a week, a month. */
    span: number;
    series: ChartSeries[];
    /** A horizontal reference line (goal, target). */
    target?: number | null;
    /** A shaded range behind the data (what is typical for people like you). */
    refBand?: { from: number; to: number; label: string } | null;
    overlay?: ChartOverlay;
    step?: ChartStep;
    selected: number | null;
    onSelect: (index: number | null) => void;
    /** What the chart shows, for screen readers; the data list below carries the numbers. */
    label: string;
    height?: number;
    /** Lower is better (pace): flips the axis so up still means better. */
    invert?: boolean;
    /** Value axis starts at zero (counts, volume, distance). */
    fromZero?: boolean;
    /** What the values are, when plain numbers would mislead: minutes read as a time (22:45), kilos from 10,000 up in tonnes. */
    axis?: "clock" | "weight";
    /** Leave the value axis unlabelled (privacy: hide sensitive numbers). */
    hideValues?: boolean;
    /** The point picked out while nothing is being scrubbed. */
    focus?: number | null;
    /** Own x labels, for an axis that isn't dates (sets, meals, hours). */
    ticks?: { t: number; label: string }[];
    /** A click or tap on a point that didn't drag. */
    onOpen?: (index: number) => void;
    /** Numbered pins on points of the first series (the sets on a heart-rate trace); `active` is the one being placed. */
    markers?: { index: number; label: string; active?: boolean }[];
    /** The day's sleep and sessions, or a longer range's sick days, as a row of lines and icons above the plot, in the points' `t` units. */
    activities?: ActivitySpan[];
    /** A point's own label ("06:35"): new axis labels when zoomed into a chart with its own `ticks`. */
    pointLabel?: (index: number) => string;
    /** The name of a moment in the points' `t` units, for where a stretch starts and ends ("24:00") and the labels when zoomed. */
    moment?: (t: number) => string;
    /** When zoomed, a label every so many points: the choices, smallest first. */
    tickSteps?: number[];
    /** What makes it another chart, which starts zoomed out; without, any change in the points. */
    dataKey?: string;
    /** Zoom held by the page (indexes into `points`, fractions while the strip is dragged), so it can put "Reset zoom" in its own controls. Without
     *  `onZoom` the chart keeps it and shows its own reset. */
    zoom?: [number, number] | null;
    onZoom?: (zoom: [number, number] | null) => void;
}

const PAD = { top: 12, right: 44, bottom: 26, left: 4 };
const MAX_BAR = 44;
/** With more points than this, a line keeps no dots (only the selected one). */
const DOT_LIMIT = 16;
/** Zooming with a mouse: a press that moves this far is a drag across, not a click. (Touch zooms with the strip.) */
const DRAG_PX = 6;
/** A zoomed window shows at least this many points. */
const MIN_ZOOM = 3;
/** Room above the plot for the activity row (icons over their lines). */
const ACTIVITY_ROOM = 30;

interface Drag { anchor: number; x: number; active: boolean }

/**
 * The one chart of Insights: time across, one value scale, lines, dots and bars from the same baseline. Press and drag
 * (or hover, or arrow keys) picks a point; the page's header shows it. Thin marks, a hairline grid, values on the right.
 * Dragging across with a mouse zooms into that stretch (touch zooms with the page's zoom strip); double-click, Escape
 * or "Reset zoom" zooms out.
 */
function TimeChart({ points: allPoints, span, series, target, refBand, overlay, step, selected: selectedAll, onSelect: onSelectAll, label, height = 224, invert, fromZero, axis, hideValues, focus: focusAll = null, ticks: ticksAll, onOpen: onOpenAll, markers: markersAll, activities, pointLabel, moment, tickSteps, dataKey, zoom, onZoom }: TimeChartProps) {
    const boxRef = useRef<HTMLDivElement>(null);
    const { width, scale: rootScale } = useChartBox(boxRef);
    const pressed = useRef(false);
    const zoneId = useId();
    const downX = useRef(0);
    const drag = useRef<Drag | null>(null);
    const svgRef = useRef<SVGSVGElement>(null);
    // The zoomed window, as indexes into all points; the brush is the stretch being dragged, in shown indexes.
    const [ownView, setOwnView] = useState<[number, number] | null>(null);
    const view = onZoom ? zoom ?? null : ownView;
    const setView = useCallback((v: [number, number] | null) => (onZoom ? onZoom(v) : setOwnView(v)), [onZoom]);
    const [brush, setBrush] = useState<[number, number] | null>(null);
    // One point more on each side of the window: the line runs on to the plot's edges, where it's clipped.
    const offset = view ? Math.max(0, Math.floor(view[0]) - 1) : 0;
    const points = view ? allPoints.slice(offset, Math.ceil(view[1]) + 2) : allPoints;
    /** The shown points whose middle is inside the window: what can be picked. */
    const [first, last] = view ? [Math.max(0, Math.ceil(view[0] - 0.5) - offset), Math.min(points.length - 1, Math.floor(view[1] + 0.5) - offset)] : [0, points.length - 1];
    const local = (i: number | null) => (i == null || i - offset < first || i - offset > last ? null : i - offset);
    const selected = local(selectedAll);
    const focus = local(focusAll);
    const onSelect = useCallback((i: number | null) => onSelectAll(i == null ? null : i + offset), [onSelectAll, offset]);
    const onOpen = onOpenAll ? (i: number) => onOpenAll(i + offset) : undefined;
    const markers = markersAll?.flatMap(m => (local(m.index) == null ? [] : [{ ...m, index: m.index - offset }]));

    // A new range or bucket makes the old index meaningless (keyed on the data's shape, not its identity).
    const shape = `${points.length}:${points[0]?.t ?? ""}:${points[points.length - 1]?.t ?? ""}:${span}`;
    useEffect(() => { onSelect(null); }, [shape, onSelect]);
    // Other data (another day, range or bucket) starts zoomed out.
    const fullShape = dataKey ?? `${allPoints.length}:${allPoints[0]?.t ?? ""}:${allPoints[allPoints.length - 1]?.t ?? ""}:${span}`;
    const zoomOut = useEffectEvent(() => { setView(null); setBrush(null); });
    useEffect(() => zoomOut(), [fullShape]);
    // Let go anywhere (off the chart, outside the window): a drag never stays half-made.
    useEffect(() => {
        // The chart's own pointerup runs first (React's listener sits below the window), so a finished zoom is already done.
        const end = () => { if (drag.current) { drag.current = null; setBrush(null); } };
        window.addEventListener("pointerup", end);
        window.addEventListener("pointercancel", end);
        window.addEventListener("blur", end);
        return () => { window.removeEventListener("pointerup", end); window.removeEventListener("pointercancel", end); window.removeEventListener("blur", end); };
    }, []);

    const n = points.length;
    /** The moment at a (fractional) index into all points; past the last one, the end of its bucket. */
    const timeAt = (i: number) => {
        const k = Math.min(allPoints.length - 1, Math.max(0, Math.floor(i)));
        return allPoints[k].t + (i - k) * ((allPoints[k + 1]?.t ?? allPoints[k].t + span) - allPoints[k].t);
    };
    const t0 = !n ? 0 : view ? timeAt(view[0]) : points[0].t;
    const t1 = !n ? 1 : view ? timeAt(view[1] + 1) : points[n - 1].t + span;
    const plotW = Math.max(1, width - PAD.left - PAD.right);
    const padTop = activities?.length ? PAD.top + ACTIVITY_ROOM : PAD.top;
    const plotH = height - padTop - PAD.bottom;
    const xOf = (t: number) => PAD.left + ((t + span / 2 - t0) / (t1 - t0)) * plotW;
    /** The left edge of a moment, not the middle of its slot: where a stretch starts or ends. */
    const edgeOf = (t: number) => PAD.left + ((Math.min(t1, Math.max(t0, t)) - t0) / (t1 - t0)) * plotW;

    // Values per stack (bars on top of each other) and loose values, for the scale.
    const stacks = new Map<string, ChartSeries[]>();
    series.filter(s => s.kind === "bars" && s.stack).forEach(s => stacks.set(s.stack!, [...(stacks.get(s.stack!) ?? []), s]));
    const all: number[] = [];
    points.forEach(p => {
        series.forEach(s => { if (!s.stack && !s.behind && p.values[s.key] != null) all.push(p.values[s.key]!); });
        stacks.forEach(group => all.push(group.reduce((sum, s) => sum + (p.values[s.key] ?? 0), 0)));
    });
    series.forEach(s => s.band?.forEach(k => points.forEach(p => { if (p.values[k] != null) all.push(p.values[k]!); })));
    if (target != null) all.push(target);
    if (refBand) all.push(refBand.from, refBand.to);
    if (step && !view) all.push(step.before, step.after);
    const hasBars = series.some(s => s.kind === "bars" && !s.behind);
    let lo = all.length ? Math.min(...all) : 0, hi = all.length ? Math.max(...all) : 1;
    if (hasBars || fromZero) { lo = Math.min(0, lo) * 1.05; hi = Math.max(0, hi) * 1.05; }
    else { const pad = (hi - lo) * 0.07 || Math.abs(hi) * 0.02 || 1; lo -= pad; hi += pad; }
    const nice = (axis === "clock" ? clockScale : niceScale)(lo, hi);
    const tickGap = nice.ticks.length > 1 ? nice.ticks[1] - nice.ticks[0] : undefined;
    // Zoomed, the scale eases to what the window needs instead of jumping while it's dragged along.
    const [scaleLo, scaleHi] = useEasedRange(nice.lo, nice.hi, view != null);
    const scale = { lo: scaleLo, hi: scaleHi, ticks: nice.ticks.filter(v => v >= scaleLo - 1e-6 && v <= scaleHi + 1e-6) };
    const yOf = (v: number) => {
        const f = (v - scale.lo) / (scale.hi - scale.lo || 1);
        return padTop + (invert ? f : 1 - f) * plotH;
    };
    const base = yOf(Math.max(scale.lo, Math.min(0, scale.hi)));

    // The overlay's scale is its own: what is shown of it, over the plot's height with a little air.
    const behindPoints = overlay?.points.filter(p => p.t > t0 - 2 * span && p.t < t1 + span) ?? [];
    const [overLo, overHi] = useEasedRange(...overlayScale(behindPoints.flatMap(p => p.value ?? [])), view != null);
    const overY = (v: number) => padTop + plotH * (0.92 - 0.84 * ((v - overLo) / (overHi - overLo)));
    const overRuns: [number, number][][] = [[]];
    behindPoints.forEach(p => { if (p.value == null) overRuns.push([]); else overRuns[overRuns.length - 1].push([xOf(p.t), overY(p.value)]); });
    const overMark = selected ?? focus;
    const overAt = overMark == null || !points[overMark] ? undefined : behindPoints.find(p => p.t <= points[overMark].t && points[overMark].t < p.t + span && p.value != null);

    const placed = (activities ?? []).map(a => ({ ...a, left: edgeOf(a.start), width: edgeOf(a.end) - edgeOf(a.start) })).filter(a => a.width > 0.5);
    // A day's icons all stay, they open something of that day; weeks and months pack sick days closer than their icons are wide.
    const days = placed.filter(a => a.kind === "sick" || a.kind === "injured");
    const iconAt = new Map(placeIcons(days).map((x, i) => [days[i].key, x]));

    const slot = plotW / Math.max(1, (t1 - t0) / span);
    const barSeries = series.filter(s => s.kind === "bars" && !s.behind);
    const behindSeries = series.filter(s => s.kind === "bars" && s.behind);
    const behindMax = Math.max(1, ...behindSeries.flatMap(s => points.map(p => p.values[s.key] ?? 0)));
    const behindW = Math.max(1.5, Math.min(MAX_BAR, slot * 0.7));
    const barGroups = [...new Set(barSeries.map(s => s.stack ?? s.key))];
    const groupW = Math.min(MAX_BAR * barGroups.length, slot * 0.7);
    const barW = Math.max(1.5, groupW / Math.max(1, barGroups.length) - (barGroups.length > 1 ? 2 : 0));

    // Zoomed into a chart with its own labels: a label every so many points, always on the same ones, so they slide along
    // with the data when the window moves.
    const every = tickStep(last - first + 1, 5, tickSteps);
    const nameOf = (i: number) => (moment ? moment(points[i].t) : pointLabel?.(i + offset) ?? "");
    const ticks = !ticksAll || !view || !(pointLabel || moment) ? ticksAll?.filter(k => k.t >= t0 && k.t < t1)
        : points.flatMap((p, i) => (i < first || i > last || (i + offset) % every ? [] : [{ t: p.t, label: nameOf(i) }]));
    // The window reaches the end: that has a name too.
    if (moment && view && ticks && n && last + offset === allPoints.length - 1 && allPoints.length % every === 0)
        ticks.push({ t: points[last].t + span / 2, label: moment(points[last].t + span) });
    const dated = n && !ticks ? dateTicks(t0, t1) : [];
    const xTicks = ticks
        ? ticks.map(k => ({ x: xOf(k.t), label: k.label }))
        : dated.map((t, i) => ({ x: PAD.left + ((t - t0) / (t1 - t0)) * plotW, label: dateTickLabel(t, dated[i - 1], t1 - t0) }));
    const mark = selected ?? focus;

    // Hover and arrow keys only ever land on a point that has a value for a shown series.
    // A day only the overlay knows counts too.
    const OVER = "\0over";
    const keys = [...series.map(s => s.key), OVER];
    const overOn = new Map(behindPoints.map(p => [p.t, p.value]));
    const pickable = points.slice(first, last + 1).map(p => (overlay ? { values: { ...p.values, [OVER]: overOn.get(p.t) ?? null } } : p));
    const nearest = (clientX: number) => {
        const box = boxRef.current?.getBoundingClientRect();
        if (!box || !n) return null;
        const i = nearestWithData(pickable, k => xOf(points[k + first].t), (clientX - box.left) / rootScale, keys);
        return i == null ? null : i + first;
    };
    const pick = (clientX: number) => onSelect(nearest(clientX));
    /** The shown point nearest an x, data or not: where a zoom starts and ends. */
    const indexAt = (clientX: number) => {
        const box = boxRef.current?.getBoundingClientRect();
        if (!box || !n) return 0;
        const x = (clientX - box.left) / rootScale;
        let best = first;
        points.forEach((p, i) => { if (i >= first && i <= last && Math.abs(xOf(p.t) - x) < Math.abs(xOf(points[best].t) - x)) best = i; });
        return best;
    };
    /** A shown point's name for the zoom label: its own label ("06:35") or its date. */
    const labelOf = (i: number) => (moment ? moment(points[i].t) : pointLabel?.(i + offset))
        ?? new Date(points[i].t).toLocaleDateString(locale(), { day: "numeric", month: "short" });
    const endDrag = () => { drag.current = null; setBrush(null); };
    const zoomTo = (a: number, b: number) => {
        const [from, to] = a < b ? [a, b] : [b, a];
        if (to - from + 1 >= MIN_ZOOM && to - from + 1 < last - first + 1) setView([from + offset, to + offset]);
    };
    const onPointerDown = (e: PointerEvent<SVGSVGElement>) => {
        pressed.current = true; downX.current = e.clientX; pick(e.clientX);
        if (e.pointerType !== "mouse" || e.button !== 0) return;
        try { e.currentTarget.setPointerCapture?.(e.pointerId); } catch { /* a pointer the browser no longer tracks */ }
        drag.current = { anchor: indexAt(e.clientX), x: e.clientX, active: false };
    };
    const onPointerMove = (e: PointerEvent<SVGSVGElement>) => {
        const d = drag.current;
        if (d && !d.active && Math.abs(e.clientX - d.x) > DRAG_PX) d.active = true;
        if (d?.active) { setBrush([d.anchor, indexAt(e.clientX)]); onSelect(null); return; }
        if (e.pointerType === "mouse" || pressed.current) pick(e.clientX);
    };
    const release = () => { pressed.current = false; onSelect(null); };
    const onPointerUp = (e: PointerEvent<SVGSVGElement>) => {
        try { e.currentTarget.releasePointerCapture?.(e.pointerId); } catch { /* the pointer is already gone */ }
        const d = drag.current;
        if (d?.active) {
            zoomTo(d.anchor, indexAt(e.clientX));
            endDrag();
            pressed.current = false;
            return;
        }
        endDrag();
        const i = pressed.current && Math.abs(e.clientX - downX.current) < 6 ? nearest(e.clientX) : null;
        if (e.pointerType !== "mouse") release(); else pressed.current = false;
        if (i != null) onOpen?.(i);
    };
    const onKey = (e: KeyboardEvent) => {
        if (!n) return;
        if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
            e.preventDefault();
            const next = stepWithData(pickable, selected == null ? null : selected - first, e.key === "ArrowLeft" ? -1 : 1, keys);
            onSelect(next == null ? null : next + first);
        } else if (e.key === "Enter" && selected != null) onOpen?.(selected);
        else if (e.key === "Escape") { if (selected == null && view) setView(null); else onSelect(null); }
    };

    // A vertical gradient with hard edges at the zone bounds, so one path takes every zone's colour.
    const zoneStops = ({ bounds, colors }: NonNullable<ChartSeries["zones"]>) => {
        const edges = bounds.map(b => Math.min(1, Math.max(0, (yOf(b + 0.5) - padTop) / plotH))).reverse();
        const top = [...colors].reverse();
        return top.flatMap((color, i) => [
            <stop key={`${i}a`} offset={i === 0 ? 0 : edges[i - 1]} stopColor={color} />,
            <stop key={`${i}b`} offset={i === top.length - 1 ? 1 : edges[i]} stopColor={color} />,
        ]);
    };
    const colorOf = (s: ChartSeries, v: number) => {
        if (!s.zones) return s.color;
        const i = s.zones.bounds.findIndex(b => v < b + 0.5);
        return s.zones.colors[i === -1 ? s.zones.bounds.length : i];
    };
    const linePath = (s: ChartSeries) => {
        const runs: [number, number][][] = [];
        const bridge = s.gaps === true ? 0 : s.gaps || Infinity;
        let missing = 0;
        points.forEach(p => {
            const v = p.values[s.key];
            if (v == null) { missing++; return; }
            if (!runs.length || missing > bridge) runs.push([]);
            runs[runs.length - 1].push([xOf(p.t), yOf(v)]);
            missing = 0;
        });
        return runs.map(s.smooth ? smoothPath : straightPath).join("");
    };
    const areaPath = (s: ChartSeries) => {
        const pts = points.filter(p => p.values[s.key] != null);
        if (pts.length < 2) return "";
        return `${linePath(s)}L${xOf(pts[pts.length - 1].t).toFixed(1)},${base.toFixed(1)}L${xOf(pts[0].t).toFixed(1)},${base.toFixed(1)}Z`;
    };
    const stepPath = ({ at, from, to, before, after }: ChartStep) => {
        const x = edgeOf(at).toFixed(1), low = yOf(before).toFixed(1), high = yOf(after).toFixed(1);
        return (at > t0 ? `M${edgeOf(from).toFixed(1)},${low}H${x}${at < t1 ? `V${high}` : ""}` : `M${x},${high}`) + (at < t1 ? `H${edgeOf(to).toFixed(1)}` : "");
    };
    const bandPath = (s: ChartSeries, [low, high]: [string, string]) => {
        // It stops where its line does.
        const bridge = s.gaps === true ? 0 : s.gaps || Infinity;
        const runs: ChartPoint[][] = [];
        let missing = 0;
        points.forEach(p => {
            if (p.values[low] == null || p.values[high] == null) { missing++; return; }
            if (!runs.length || missing > bridge) runs.push([]);
            runs[runs.length - 1].push(p);
            missing = 0;
        });
        return runs.filter(r => r.length > 1).map(r => {
            const edge = (k: string) => r.map(p => [xOf(p.t), yOf(p.values[k]!)] as [number, number]);
            // Out along the top, back along the bottom.
            const line = s.smooth ? smoothPath : straightPath;
            return `${line(edge(high))}${line(edge(low).reverse()).replace("M", "L")}Z`;
        }).join("");
    };
    const bar = (x: number, yTop: number, yBottom: number, color: string, key: string, round: "top" | "bottom" | "none") => {
        const h = Math.max(0, yBottom - yTop);
        if (h < 0.5) return null;
        const r = Math.min(4, barW / 2, h);
        // Only the outer end of a stack is rounded (the data end of its top segment); the baseline and the segments between stay square.
        const d = round === "top"
            ? `M${x},${yBottom}V${yTop + r}Q${x},${yTop} ${x + r},${yTop}H${x + barW - r}Q${x + barW},${yTop} ${x + barW},${yTop + r}V${yBottom}Z`
            : round === "bottom"
                ? `M${x},${yTop}V${yBottom - r}Q${x},${yBottom} ${x + r},${yBottom}H${x + barW - r}Q${x + barW},${yBottom} ${x + barW},${yBottom - r}V${yTop}Z`
                : `M${x},${yTop}H${x + barW}V${yBottom}H${x}Z`;
        return <path key={key} d={d} fill={color} />;
    };

    return (
        // The chart is one image to a screen reader, so what can be pressed sits beside it, not inside.
        <div className="tchart-box">
            {view && !onZoom && (
                <Button variant="soft" size="sm" className="tchart-reset" icon={<RotateCcw size={14} aria-hidden />}
                    onClick={() => setView(null)}>{tr("Reset zoom")}</Button>
            )}
            <div ref={boxRef} className="tchart" style={{ height: rem(height) }} tabIndex={0} role="img" aria-label={label}
                onKeyDown={onKey} onBlur={() => onSelect(null)}>
                {width > 0 && (
                    <svg ref={svgRef} {...chartFrame(width, height, rootScale)} onPointerDown={onPointerDown} onPointerMove={onPointerMove}
                        onPointerUp={onPointerUp} onDoubleClick={() => setView(null)}
                        onPointerCancel={() => { endDrag(); release(); }}
                        onPointerLeave={e => { if (e.pointerType === "mouse" && !drag.current?.active) release(); }}>
                        {scale.ticks.map(v => (
                            <g key={v}>
                                <line x1={PAD.left} x2={PAD.left + plotW} y1={yOf(v)} y2={yOf(v)} className="tchart-grid" />
                                {!hideValues && <text x={width - 2} y={yOf(v)} dy="0.32em" textAnchor="end" className="tchart-axis">{axis === "clock" ? clockLabel(v) : axis === "weight" && hi >= 10_000 ? weightLabel(v) : compactNumber(v, tickGap)}</text>}
                            </g>
                        ))}
                        {placeLabels(xTicks, PAD.left + plotW).map(k => (
                            <text key={`${k.x}-${k.label}`} x={k.x} y={height - 6} textAnchor={k.anchor} className="tchart-axis">{k.label}</text>
                        ))}
                        {mark != null && points[mark] && (
                            <line x1={xOf(points[mark].t)} x2={xOf(points[mark].t)} y1={padTop} y2={padTop + plotH} className="tchart-cursor" />
                        )}

                        {view && <clipPath id={`${zoneId}plot`}><rect x={PAD.left} y={0} width={plotW} height={padTop + plotH + 2} /></clipPath>}
                        <g clipPath={view ? `url(#${zoneId}plot)` : undefined}>
                            {/* Bars on their own scale, behind everything else. */}
                            {behindSeries.map(s => points.map((p, i) => {
                                const v = p.values[s.key];
                                if (v == null || v <= 0) return null;
                                const bottom = padTop + plotH;
                                const r = Math.min(3, behindW / 2);
                                const top = bottom - Math.max(r, (v / behindMax) * plotH * 0.6);
                                const x = xOf(p.t) - behindW / 2;
                                return (
                                    <path key={`bh-${s.key}-${i}`} className={mark != null && mark !== i ? "tchart-behind tchart-dim" : "tchart-behind"} fill={s.color}
                                        d={`M${x},${bottom}V${top + r}Q${x},${top} ${x + r},${top}H${x + behindW - r}Q${x + behindW},${top} ${x + behindW},${top + r}V${bottom}Z`} />
                                );
                            }))}

                            {/* Bars: each stack (or loose bar series) is a group side by side in the slot. */}
                            {points.map((p, i) => barGroups.map((g, gi) => {
                                const left = xOf(p.t) - groupW / 2 + gi * (groupW / barGroups.length) + (barGroups.length > 1 ? 1 : 0);
                                const members = barSeries.filter(s => (s.stack ?? s.key) === g);
                                const dim = mark != null && mark !== i;
                                let up = 0;
                                const visible = members.filter(s => (p.values[s.key] ?? 0) !== 0);
                                return (
                                    <g key={`${i}-${g}`} className={dim ? "tchart-dim" : undefined}>
                                        {members.map(s => {
                                            const v = p.values[s.key];
                                            if (v == null || v === 0) return null;
                                            if (v < 0) return bar(left, base, yOf(v), s.negativeColor ?? s.color, s.key, "bottom");
                                            const isTop = visible[visible.length - 1] === s;
                                            // A 2px surface gap between stacked segments.
                                            const yBottom = yOf(up) - (up > 0 ? 2 : 0);
                                            up += v;
                                            return bar(left, yOf(up), yBottom, s.color, s.key, isTop ? "top" : "none");
                                        })}
                                    </g>
                                );
                            }))}

                            {refBand && (
                                <g>
                                    <rect x={PAD.left} width={plotW} y={yOf(refBand.to)} height={Math.max(0, yOf(refBand.from) - yOf(refBand.to))} className="tchart-refband"><title>{refBand.label}</title></rect>
                                </g>
                            )}

                            {target != null && (
                                <g>
                                    <line x1={PAD.left} x2={PAD.left + plotW} y1={yOf(target)} y2={yOf(target)} className="tchart-target" />
                                </g>
                            )}

                            {series.map(s => s.band && <path key={`b-${s.key}`} d={bandPath(s, s.band)} fill="var(--chart-1-wash)" className="tchart-band" />)}
                            {series.filter(s => s.kind === "line" && s.area).map(s => <path key={`a-${s.key}`} d={areaPath(s)} fill="var(--chart-1-wash)" />)}
                            {overlay && (
                                <g className="tchart-over" aria-hidden>
                                    {["tchart-over-edge", "tchart-over-line"].map(c => <path key={c} className={c} d={overRuns.map(r => (r.length > 1 ? straightPath(r) : "")).join("")} />)}
                                    {/* A day on its own between two without data. */}
                                    {overRuns.filter(r => r.length === 1).map(([[x, y]]) => <circle key={x} cx={x} cy={y} r={2} className="tchart-over-dot" />)}
                                    {overAt && <circle cx={xOf(overAt.t)} cy={overY(overAt.value!)} r={3.5} className="tchart-over-dot" />}
                                </g>
                            )}
                            {step && step.from < t1 && step.to > t0 && (
                                <g aria-hidden>
                                    {["tchart-step-edge", "tchart-step"].map(c => <path key={c} className={c} d={stepPath(step)} />)}
                                </g>
                            )}
                            {series.filter(s => s.kind === "dots" && s.quiet).map(s => points.map((p, i) => p.values[s.key] == null ? null : (
                                <circle key={`${s.key}-${i}`} cx={xOf(p.t)} cy={yOf(p.values[s.key]!)} r={2.25}
                                    stroke={s.color} className="tchart-quiet" />
                            )))}
                            {series.filter(s => s.kind === "line").map(s => (
                                <g key={`l-${s.key}`}>
                                    {s.zones && (
                                        <linearGradient id={`${zoneId}${s.key}`} gradientUnits="userSpaceOnUse" x1={0} x2={0} y1={padTop} y2={padTop + plotH}>
                                            {zoneStops(s.zones)}
                                        </linearGradient>
                                    )}
                                    <path d={linePath(s)} fill="none" stroke={s.zones ? `url(#${zoneId}${s.key})` : s.color} className={s.dashed ? "tchart-line tchart-dashed" : "tchart-line"} />
                                    {(last - first < DOT_LIMIT && !s.dashed && !s.plain ? points.map((_, i) => i) : mark != null ? [mark] : []).map(i => {
                                        const v = points[i]?.values[s.key];
                                        return v == null ? null : (
                                            <circle key={i} cx={xOf(points[i].t)} cy={yOf(v)} r={mark === i ? 4.5 : 2.75} fill={colorOf(s, v)} className={mark === i ? "tchart-dot" : "tchart-dot tchart-dot-small"} />
                                        );
                                    })}
                                </g>
                            ))}
                            {/* Marks on a line (records) sit on top of it. */}
                            {series.filter(s => s.kind === "dots" && !s.quiet).map(s => points.map((p, i) => p.values[s.key] == null ? null : (
                                <circle key={`${s.key}-${i}`} cx={xOf(p.t)} cy={yOf(p.values[s.key]!)} r={4}
                                    fill={s.color} className="tchart-dot" />
                            )))}
                            {markers?.map(m => {
                                const v = points[m.index]?.values[series[0]?.key];
                                if (v == null) return null;
                                const x = xOf(points[m.index].t), y = yOf(v);
                                return (
                                    <g key={m.label} className={`tchart-pin${m.active ? " active" : ""}`} aria-hidden>
                                        <line x1={x} x2={x} y1={y - 4} y2={y - 12} />
                                        <circle cx={x} cy={y - 20} r={8} />
                                        <text x={x} y={y - 20} textAnchor="middle" dominantBaseline="central">{m.label}</text>
                                    </g>
                                );
                            })}
                        </g>
                        {brush && points[brush[0]] && points[brush[1]] && (() => {
                            // What stays is sharp; the rest dims under a veil, two hairline edges and the span's start and end on top.
                            const [a, b] = brush[0] < brush[1] ? brush : [brush[1], brush[0]];
                            const x = edgeOf(points[a].t), x2 = edgeOf(points[b].t + span);
                            const text = `${labelOf(a)} – ${moment ? moment(points[b].t + span) : labelOf(b)}`;
                            const w = text.length * 6.2 + 16;
                            const lx = Math.min(Math.max(PAD.left, (x + x2) / 2 - w / 2), PAD.left + plotW - w);
                            return (
                                <g className="tchart-brush" aria-hidden>
                                    <rect x={PAD.left} y={padTop} width={Math.max(0, x - PAD.left)} height={plotH} className="tchart-veil" />
                                    <rect x={x2} y={padTop} width={Math.max(0, PAD.left + plotW - x2)} height={plotH} className="tchart-veil" />
                                    <line x1={x} x2={x} y1={padTop} y2={padTop + plotH} className="tchart-brush-edge" />
                                    <line x1={x2} x2={x2} y1={padTop} y2={padTop + plotH} className="tchart-brush-edge" />
                                    <rect x={lx} y={padTop + 4} width={w} height={20} rx={10} className="tchart-brush-pill" />
                                    <text x={lx + w / 2} y={padTop + 14} textAnchor="middle" dominantBaseline="central" className="tchart-brush-text">{text}</text>
                                </g>
                            );
                        })()}
                    </svg>
                )}
            </div>
            {width > 0 && activities && activities.length > 0 && (
                <ActivityRow style={{ left: 0, right: 0, top: rem(PAD.top - 6), height: rem(ACTIVITY_ROOM) }} items={placed.map(a => ({ ...a, icon: iconAt.get(a.key) }))} />
            )}
        </div>
    );
}

export default TimeChart;
