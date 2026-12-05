import { Area, Bar, CartesianGrid, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Scatter, Tooltip, XAxis, YAxis } from "recharts";
import { AXIS_TICK, VizTooltip } from "./ChartParts.tsx";
import { formatTick, niceAxis, timeTicks } from "./chartAxis.ts";
import type { DayPoint } from "../healthSeries.ts";

const DAY = 86_400_000;

interface HealthChartProps {
    points: DayPoint[];
    /** Daily totals as bars (steps, sleep); vitals as dots (resting HR, HRV). */
    kind: "bars" | "dots";
    format: (v: number) => string;
    /** Axis labels can be shorter than the tooltip's. */
    formatAxis?: (v: number) => string;
    valueLabel: string;
    goal?: { value: number; label: string };
    /** Extra tooltip rows for a day (e.g. sleep stages). */
    details?: (date: string) => { label: string; value: string }[];
    ariaLabel: string;
}

const fmtDay = (t: number) => new Date(t).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" });

/** One day per bar or dot, the 7-day average as the line people read, and the baseline as a faint band. */
function HealthChart({ points, kind, format, formatAxis = format, valueLabel, goal, details, ariaLabel }: HealthChartProps) {
    // A panel only draws its chart when the period has readings, so there is always a first and last day.
    const first = points[0].t, last = points.at(-1)!.t;
    const spanDays = (last - first) / DAY;
    const values = points.flatMap(p => [p.value, p.avg, ...(p.band ?? [])]).filter((v): v is number => v != null);
    const lo = kind === "bars" ? 0 : Math.min(...values) * 0.95;
    const hi = Math.max(...values, goal?.value ?? 0) * (kind === "bars" ? 1.05 : 1.03);
    const { domain, ticks } = niceAxis(lo, hi);
    const xTicks = timeTicks(new Date(first), new Date(last));
    const hasBand = points.some(p => p.band);
    const dense = points.length > 90;

    return (
        <>
            <div className="viz-chart health-chart" role="img" aria-label={ariaLabel}>
                <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart data={points} margin={{ top: 12, right: 12, bottom: 0, left: 0 }}>
                        <CartesianGrid vertical={false} stroke="var(--viz-grid)" />
                        <XAxis
                            dataKey="t"
                            type="number"
                            scale="time"
                            domain={[first - DAY / 2, last + DAY / 2]}
                            ticks={xTicks}
                            tickFormatter={(t: number, i: number) => formatTick(t, xTicks[i - 1], spanDays)}
                            tick={AXIS_TICK}
                            tickLine={false}
                            axisLine={false}
                            tickMargin={8}
                        />
                        <YAxis domain={domain} ticks={ticks} allowDataOverflow tickFormatter={formatAxis} tick={AXIS_TICK} tickLine={false} axisLine={false} width={52} />
                        <Tooltip
                            cursor={{ stroke: "var(--viz-axis)", strokeDasharray: "3 3" }}
                            content={({ active, payload }) => {
                                const p = payload?.[0]?.payload as DayPoint | undefined;
                                if (!active || !p) return null;
                                return (
                                    <VizTooltip
                                        title={fmtDay(p.t)}
                                        rows={[
                                            { label: valueLabel, value: p.value == null ? "No data" : format(p.value), color: "var(--viz-axis)" },
                                            ...(p.avg == null ? [] : [{ label: "7-day average", value: format(p.avg), color: "var(--viz-1)" }]),
                                            ...(p.band ? [{ label: "Your usual", value: `${format(p.band[0])} – ${format(p.band[1])}` }] : []),
                                            ...(p.value == null || !details ? [] : details(p.date)),
                                        ]}
                                    />
                                );
                            }}
                        />
                        {hasBand && (
                            <Area dataKey="band" stroke="none" fill="var(--viz-1)" fillOpacity={0.12} isAnimationActive={false} activeDot={false} connectNulls={false} />
                        )}
                        {goal && <ReferenceLine y={goal.value} stroke="var(--viz-goal)" strokeDasharray="4 4" ifOverflow="extendDomain" />}
                        {kind === "bars" ? (
                            <Bar dataKey="value" fill="var(--viz-axis)" fillOpacity={0.45} maxBarSize={14} radius={[2, 2, 0, 0]} isAnimationActive={false} />
                        ) : (
                            <Scatter
                                dataKey="value"
                                isAnimationActive={false}
                                shape={(props: { cx?: number; cy?: number; payload?: DayPoint }) =>
                                    props.cx == null || props.cy == null || props.payload?.value == null ? <g /> : (
                                        <circle cx={props.cx} cy={props.cy} r={dense ? 2 : 3} fill="var(--viz-axis)" fillOpacity={dense ? 0.45 : 0.7} />
                                    )}
                            />
                        )}
                        <Line
                            type="monotone"
                            dataKey="avg"
                            stroke="var(--viz-1)"
                            strokeWidth={2}
                            dot={false}
                            connectNulls={false}
                            activeDot={{ r: 4.5, fill: "var(--viz-1)", stroke: "var(--viz-surface)", strokeWidth: 2 }}
                            isAnimationActive={false}
                        />
                    </ComposedChart>
                </ResponsiveContainer>
            </div>
            <ul className="trend-legend">
                <li><span className={`trend-key ${kind === "bars" ? "health-key-bar" : "body-key-raw"}`} aria-hidden />{valueLabel}</li>
                <li><span className="trend-key trend-key-series plain" aria-hidden />7-day average</li>
                {hasBand && <li><span className="trend-key health-key-band" aria-hidden />Your usual range</li>}
                {goal && <li><span className="trend-key health-key-goal" aria-hidden />{goal.label}</li>}
            </ul>
        </>
    );
}

export default HealthChart;
