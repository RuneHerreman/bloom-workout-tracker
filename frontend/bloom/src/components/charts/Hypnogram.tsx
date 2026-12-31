import { useEffect, useRef, type KeyboardEvent, type PointerEvent } from "react";
import { chartFrame, rem, useChartBox } from "./chartBox.ts";
import { overlayScale } from "./overlayScale.ts";
import { smoothPath } from "./smoothPath.ts";
import { nightReadingAt } from "./nightReading.ts";
import "./charts.css";
import { locale } from "../../i18n/index.ts";

export interface HypnogramRow {
    key: string;
    label: string;
    color: string;
}

export interface HypnogramSpan {
    /** A `HypnogramRow.key`. */
    row: string;
    /** Minutes after the night's start. */
    startMin: number;
    endMin: number;
}

interface HypnogramProps {
    /** Top to bottom: lightest sleep (awake) first, deepest last. */
    rows: HypnogramRow[];
    spans: HypnogramSpan[];
    /** When the night started (ms); the axis shows clock times from it. */
    start: number;
    /** How long the night was, in minutes. */
    totalMin: number;
    /** A second measurement over the stages (heart rate), in minutes after the start: a line on its own scale; the stages step back for it. */
    over?: { min: number; value: number | null }[];
    selected: number | null;
    /** Where the cursor is, in minutes after the start. */
    at: number | null;
    /** The stretch under the cursor, and the cursor's own minute. */
    onSelect: (index: number | null, at?: number) => void;
    label: string;
    height?: number;
}

/** With a line over the stages the arrow keys walk along it in steps of this many minutes. */
const KEY_STEP = 5;

const PAD = { top: 6, right: 52, bottom: 26, left: 4 };

const clock = (ms: number) => new Date(ms).toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" });

/**
 * A night over time: one row per sleep stage, each stretch a block in its row, thin steps between them. The cursor is
 * where the pointer is, never pulled to a block's middle: the page's header shows the stretch and the line's value there.
 */
function Hypnogram({ rows, spans, start, totalMin, over = [], selected, at, onSelect, label, height = 208 }: HypnogramProps) {
    const boxRef = useRef<HTMLDivElement>(null);
    const { width, scale } = useChartBox(boxRef);
    const pressed = useRef(false);

    useEffect(() => { onSelect(null); }, [start, onSelect]);

    const plotW = Math.max(1, width - PAD.left - PAD.right);
    const plotH = height - PAD.top - PAD.bottom;
    const rowH = plotH / Math.max(1, rows.length);
    const blockH = Math.min(28, rowH * 0.72);
    const xOf = (min: number) => PAD.left + (min / Math.max(1, totalMin)) * plotW;
    const rowIndex = new Map(rows.map((r, i) => [r.key, i]));
    const yMid = (row: string) => PAD.top + ((rowIndex.get(row) ?? 0) + 0.5) * rowH;
    const colorOf = new Map(rows.map(r => [r.key, r.color]));

    // Whole hours on the clock, every two when the night is long.
    const every = totalMin > 6 * 60 ? 2 : 1;
    const firstHour = Math.ceil(start / 3_600_000) * 3_600_000;
    const ticks: { x: number; label: string }[] = [];
    for (let t = firstHour; t <= start + totalMin * 60_000; t += 3_600_000) {
        if (new Date(t).getHours() % every === 0) ticks.push({ x: xOf((t - start) / 60_000), label: clock(t) });
    }

    const overValues = over.flatMap(p => p.value ?? []);
    const [overLo, overHi] = overlayScale(overValues);
    const overY = (v: number) => PAD.top + plotH * (0.96 - 0.92 * ((v - overLo) / (overHi - overLo)));
    const runs: [number, number][][] = [[]];
    over.forEach(p => { if (p.value == null) runs.push([]); else runs[runs.length - 1].push([xOf(p.min), overY(p.value)]); });
    const line = runs.map(r => (r.length > 1 ? smoothPath(r) : "")).join("");
    const cursor = selected == null ? null : at;
    const overAt = cursor == null ? null : nightReadingAt(over, cursor);

    const pickMinute = (raw: number) => {
        if (!spans.length) return;
        const min = Math.max(0, Math.min(totalMin, raw));
        let best = 0, dist = Infinity;
        spans.forEach((s, i) => {
            const d = min < s.startMin ? s.startMin - min : min > s.endMin ? min - s.endMin : 0;
            if (d < dist) { dist = d; best = i; }
        });
        onSelect(best, min);
    };
    const pick = (clientX: number) => {
        const box = boxRef.current?.getBoundingClientRect();
        if (box) pickMinute((((clientX - box.left) / scale - PAD.left) / plotW) * totalMin);
    };
    const onPointerDown = (e: PointerEvent) => { pressed.current = true; pick(e.clientX); };
    const onPointerMove = (e: PointerEvent) => { if (e.pointerType === "mouse" || pressed.current) pick(e.clientX); };
    const release = () => { pressed.current = false; onSelect(null); };
    const onKey = (e: KeyboardEvent) => {
        if (!spans.length) return;
        if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
            e.preventDefault();
            const step = e.key === "ArrowLeft" ? -1 : 1;
            if (overValues.length) { pickMinute(cursor == null ? (step > 0 ? 0 : totalMin) : cursor + step * KEY_STEP); return; }
            const next = selected == null ? (step > 0 ? 0 : spans.length - 1) : Math.max(0, Math.min(spans.length - 1, selected + step));
            onSelect(next, (spans[next].startMin + spans[next].endMin) / 2);
        } else if (e.key === "Escape") onSelect(null);
    };

    return (
        <div ref={boxRef} className="tchart" style={{ height: rem(height) }} tabIndex={0} role="img" aria-label={label}
            onKeyDown={onKey} onBlur={() => onSelect(null)}>
            {width > 0 && (
                <svg {...chartFrame(width, height, scale)} onPointerDown={onPointerDown} onPointerMove={onPointerMove}
                    onPointerUp={e => { if (e.pointerType !== "mouse") release(); else pressed.current = false; }}
                    onPointerCancel={release} onPointerLeave={e => { if (e.pointerType === "mouse") release(); }}>
                    {rows.map(r => (
                        <g key={r.key}>
                            <line x1={PAD.left} x2={PAD.left + plotW} y1={yMid(r.key)} y2={yMid(r.key)} className="tchart-grid" />
                            <text x={width - 2} y={yMid(r.key)} dy="0.32em" textAnchor="end" className="tchart-axis">{r.label}</text>
                        </g>
                    ))}
                    {ticks.map((k, i) => <text key={i} x={k.x} y={height - 6} textAnchor="middle" className="tchart-axis">{k.label}</text>)}
                    {/* The steps from one stage to the next. */}
                    {spans.slice(1).map((s, i) => (
                        <line key={`s${i}`} x1={xOf(s.startMin)} x2={xOf(s.startMin)} y1={yMid(spans[i].row)} y2={yMid(s.row)} className="hypno-step" />
                    ))}
                    <g className={overValues.length ? "hypno-back" : undefined}>{spans.map((s, i) => {
                        const x = xOf(s.startMin), w = Math.max(1, xOf(s.endMin) - x);
                        return (
                            <rect key={i} x={x} y={yMid(s.row) - blockH / 2} width={w} height={blockH} rx={Math.min(3, w / 2)}
                                fill={colorOf.get(s.row)} className={selected != null && selected !== i ? "tchart-dim" : undefined} />
                        );
                    })}</g>
                    {cursor != null && <line x1={xOf(cursor)} x2={xOf(cursor)} y1={PAD.top} y2={PAD.top + plotH} className="tchart-cursor" />}
                    {overValues.length > 0 && (
                        <g aria-hidden>
                            <path className="tchart-over-edge" d={line} />
                            <path className="tchart-over-line" d={line} />
                            {overAt && <circle cx={xOf(overAt.min)} cy={overY(overAt.value)} r={3.5} className="tchart-over-dot" />}
                        </g>
                    )}
                </svg>
            )}
        </div>
    );
}

export default Hypnogram;
