import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { compactNumber, dateTickLabel, dateTicks, niceScale } from "./axis.ts";
import { nearestWithData, stepWithData } from "./nearest.ts";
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
    /** Raw readings behind a trend: smaller, quieter dots. */
    quiet?: boolean;
    /** A dashed line (a projection). */
    dashed?: boolean;
    /** A missing value breaks the line instead of being drawn across. */
    gaps?: boolean;
    /** Colour a line by value: `colors[i]` up to `bounds[i]` (inclusive), the last colour above the highest bound. */
    zones?: { bounds: number[]; colors: string[] };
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

interface TimeChartProps {
    points: ChartPoint[];
    /** Length of one bucket (ms): a day, a week, a month. */
    span: number;
    series: ChartSeries[];
    /** A horizontal reference line (goal, target). */
    target?: number | null;
    selected: number | null;
    onSelect: (index: number | null) => void;
    /** What the chart shows, for screen readers; the data list below carries the numbers. */
    label: string;
    height?: number;
    /** Lower is better (pace): flips the axis so up still means better. */
    invert?: boolean;
    /** Value axis starts at zero (counts, volume, distance). */
    fromZero?: boolean;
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
}

const PAD = { top: 12, right: 44, bottom: 26, left: 4 };
const MAX_BAR = 44;
/** With more points than this, a line keeps no dots (only the selected one). */
const DOT_LIMIT = 16;

/**
 * The one chart of Insights: time across, one value scale, lines, dots and bars from the same baseline. Press and drag
 * (or hover, or arrow keys) picks a point; the page's header shows it. Thin marks, a hairline grid, values on the right.
 */
function TimeChart({ points, span, series, target, selected, onSelect, label, height = 224, invert, fromZero, hideValues, focus = null, ticks, onOpen, markers }: TimeChartProps) {
    const boxRef = useRef<HTMLDivElement>(null);
    const [width, setWidth] = useState(0);
    const pressed = useRef(false);
    const zoneId = useId();
    const downX = useRef(0);

    useLayoutEffect(() => {
        const el = boxRef.current;
        if (!el) return;
        const ro = new ResizeObserver(([e]) => setWidth(Math.floor(e.contentRect.width)));
        ro.observe(el);
        setWidth(Math.floor(el.getBoundingClientRect().width));
        return () => ro.disconnect();
    }, []);
    // A new range or bucket makes the old index meaningless (keyed on the data's shape, not its identity).
    const shape = `${points.length}:${points[0]?.t ?? ""}:${points[points.length - 1]?.t ?? ""}:${span}`;
    useEffect(() => { onSelect(null); }, [shape, onSelect]);

    const n = points.length;
    const t0 = n ? points[0].t : 0;
    const t1 = n ? points[n - 1].t + span : 1;
    const plotW = Math.max(1, width - PAD.left - PAD.right);
    const plotH = height - PAD.top - PAD.bottom;
    const xOf = (t: number) => PAD.left + ((t + span / 2 - t0) / (t1 - t0)) * plotW;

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
    const hasBars = series.some(s => s.kind === "bars" && !s.behind);
    let lo = all.length ? Math.min(...all) : 0, hi = all.length ? Math.max(...all) : 1;
    if (hasBars || fromZero) { lo = Math.min(0, lo); hi = Math.max(0, hi); }
    else { const pad = (hi - lo) * 0.08 || Math.abs(hi) * 0.02 || 1; lo -= pad; hi += pad; }
    const scale = niceScale(lo, hi);
    const yOf = (v: number) => {
        const f = (v - scale.lo) / (scale.hi - scale.lo || 1);
        return PAD.top + (invert ? f : 1 - f) * plotH;
    };
    const base = yOf(Math.max(scale.lo, Math.min(0, scale.hi)));

    const slot = plotW / Math.max(1, (t1 - t0) / span);
    const barSeries = series.filter(s => s.kind === "bars" && !s.behind);
    const behindSeries = series.filter(s => s.kind === "bars" && s.behind);
    const behindMax = Math.max(1, ...behindSeries.flatMap(s => points.map(p => p.values[s.key] ?? 0)));
    const behindW = Math.max(1.5, Math.min(MAX_BAR, slot * 0.7));
    const barGroups = [...new Set(barSeries.map(s => s.stack ?? s.key))];
    const groupW = Math.min(MAX_BAR * barGroups.length, slot * 0.7);
    const barW = Math.max(1.5, groupW / Math.max(1, barGroups.length) - (barGroups.length > 1 ? 2 : 0));

    const dated = n && !ticks ? dateTicks(t0, t1) : [];
    const xTicks = ticks
        ? ticks.map(k => ({ x: xOf(k.t), label: k.label }))
        : dated.map((t, i) => ({ x: PAD.left + ((t - t0) / (t1 - t0)) * plotW, label: dateTickLabel(t, dated[i - 1], t1 - t0) }));
    const mark = selected ?? focus;

    // Hover and arrow keys only ever land on a point that has a value for a shown series.
    const keys = series.map(s => s.key);
    const nearest = (clientX: number) => {
        const box = boxRef.current?.getBoundingClientRect();
        return !box || !n ? null : nearestWithData(points, i => xOf(points[i].t), clientX - box.left, keys);
    };
    const pick = (clientX: number) => onSelect(nearest(clientX));
    const onPointerDown = (e: PointerEvent) => { pressed.current = true; downX.current = e.clientX; pick(e.clientX); };
    const onPointerMove = (e: PointerEvent) => { if (e.pointerType === "mouse" || pressed.current) pick(e.clientX); };
    const release = () => { pressed.current = false; onSelect(null); };
    const onPointerUp = (e: PointerEvent) => {
        const i = pressed.current && Math.abs(e.clientX - downX.current) < 6 ? nearest(e.clientX) : null;
        if (e.pointerType !== "mouse") release(); else pressed.current = false;
        if (i != null) onOpen?.(i);
    };
    const onKey = (e: KeyboardEvent) => {
        if (!n) return;
        if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
            e.preventDefault();
            onSelect(stepWithData(points, selected, e.key === "ArrowLeft" ? -1 : 1, keys));
        } else if (e.key === "Enter" && selected != null) onOpen?.(selected);
        else if (e.key === "Escape") onSelect(null);
    };

    // A vertical gradient with hard edges at the zone bounds, so one path takes every zone's colour.
    const zoneStops = ({ bounds, colors }: NonNullable<ChartSeries["zones"]>) => {
        const edges = bounds.map(b => Math.min(1, Math.max(0, (yOf(b + 0.5) - PAD.top) / plotH))).reverse();
        const top = [...colors].reverse();
        return top.flatMap((color, i) => [
            <stop key={`${i}a`} offset={i === 0 ? 0 : edges[i - 1]} stopColor={color} />,
            <stop key={`${i}b`} offset={i === top.length - 1 ? 1 : edges[i]} stopColor={color} />,
        ]);
    };
    const colorOf = (s: ChartSeries, v: number) => {
        if (!s.zones) return s.color;
        const i = s.zones.bounds.findIndex(b => v <= b);
        return s.zones.colors[i === -1 ? s.zones.bounds.length : i];
    };
    const linePath = (s: ChartSeries) => {
        let d = "";
        let broken = true;
        points.forEach(p => {
            const v = p.values[s.key];
            if (v == null) { broken ||= !!s.gaps; return; }
            d += `${broken ? "M" : "L"}${xOf(p.t).toFixed(1)},${yOf(v).toFixed(1)}`;
            broken = false;
        });
        return d;
    };
    const areaPath = (s: ChartSeries) => {
        const pts = points.filter(p => p.values[s.key] != null);
        if (pts.length < 2) return "";
        return `${linePath(s)}L${xOf(pts[pts.length - 1].t).toFixed(1)},${base.toFixed(1)}L${xOf(pts[0].t).toFixed(1)},${base.toFixed(1)}Z`;
    };
    const bandPath = ([low, high]: [string, string]) => {
        const pts = points.filter(p => p.values[low] != null && p.values[high] != null);
        if (pts.length < 2) return "";
        const at = (p: ChartPoint, k: string) => `${xOf(p.t).toFixed(1)},${yOf(p.values[k]!).toFixed(1)}`;
        return `M${[...pts.map(p => at(p, high)), ...pts.reverse().map(p => at(p, low))].join("L")}Z`;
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
        <div ref={boxRef} className="tchart" style={{ height }} tabIndex={0} role="img" aria-label={label}
            onKeyDown={onKey} onBlur={() => onSelect(null)}>
            {width > 0 && (
                <svg width={width} height={height} onPointerDown={onPointerDown} onPointerMove={onPointerMove}
                    onPointerUp={onPointerUp}
                    onPointerCancel={release} onPointerLeave={e => { if (e.pointerType === "mouse") release(); }}>
                    {scale.ticks.map(v => (
                        <g key={v}>
                            <line x1={PAD.left} x2={PAD.left + plotW} y1={yOf(v)} y2={yOf(v)} className="tchart-grid" />
                            {!hideValues && <text x={width - 2} y={yOf(v)} dy="0.32em" textAnchor="end" className="tchart-axis">{compactNumber(v)}</text>}
                        </g>
                    ))}
                    {xTicks.map((k, i) => (
                        <text key={i} x={k.x} y={height - 6} textAnchor="middle" className="tchart-axis">{k.label}</text>
                    ))}
                    {mark != null && points[mark] && (
                        <line x1={xOf(points[mark].t)} x2={xOf(points[mark].t)} y1={PAD.top} y2={PAD.top + plotH} className="tchart-cursor" />
                    )}

                    {/* Bars on their own scale, behind everything else. */}
                    {behindSeries.map(s => points.map((p, i) => {
                        const v = p.values[s.key];
                        if (v == null || v <= 0) return null;
                        const bottom = PAD.top + plotH;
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

                    {target != null && (
                        <g>
                            <line x1={PAD.left} x2={PAD.left + plotW} y1={yOf(target)} y2={yOf(target)} className="tchart-target" />
                        </g>
                    )}

                    {series.map(s => s.band && <path key={`b-${s.key}`} d={bandPath(s.band)} fill="var(--chart-1-wash)" className="tchart-band" />)}
                    {series.filter(s => s.kind === "line" && s.area).map(s => <path key={`a-${s.key}`} d={areaPath(s)} fill="var(--chart-1-wash)" />)}
                    {series.filter(s => s.kind === "dots").map(s => points.map((p, i) => p.values[s.key] == null ? null : (
                        <circle key={`${s.key}-${i}`} cx={xOf(p.t)} cy={yOf(p.values[s.key]!)} r={s.quiet ? 2.5 : 3.5}
                            fill={s.color} className={s.quiet ? "tchart-quiet" : "tchart-dot"} />
                    )))}
                    {series.filter(s => s.kind === "line").map(s => (
                        <g key={`l-${s.key}`}>
                            {s.zones && (
                                <linearGradient id={`${zoneId}${s.key}`} gradientUnits="userSpaceOnUse" x1={0} x2={0} y1={PAD.top} y2={PAD.top + plotH}>
                                    {zoneStops(s.zones)}
                                </linearGradient>
                            )}
                            <path d={linePath(s)} fill="none" stroke={s.zones ? `url(#${zoneId}${s.key})` : s.color} className={s.dashed ? "tchart-line tchart-dashed" : "tchart-line"} />
                            {(n <= DOT_LIMIT && !s.dashed ? points.map((_, i) => i) : mark != null ? [mark] : []).map(i => {
                                const v = points[i]?.values[s.key];
                                return v == null ? null : (
                                    <circle key={i} cx={xOf(points[i].t)} cy={yOf(v)} r={mark === i ? 4.5 : 2.75} fill={colorOf(s, v)} className={mark === i ? "tchart-dot" : "tchart-dot tchart-dot-small"} />
                                );
                            })}
                        </g>
                    ))}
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
                </svg>
            )}
        </div>
    );
}

export default TimeChart;
