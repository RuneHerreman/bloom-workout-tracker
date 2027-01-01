import { useState } from "react";
import { Area, CartesianGrid, ComposedChart, Line, Tooltip, XAxis, YAxis } from "recharts";
import { AXIS_TICK, VizTooltip } from "../../insights/components/ChartParts.tsx";
import { formatTick, niceAxis, timeTicks } from "../../insights/components/chartAxis.ts";
import Graph from "../../../components/charts/Graph.tsx";
import { useEasedChart } from "../../../components/charts/motion.ts";
import type { SeriesPoint } from "../../insights/bodySeries.ts";
import { formatArrival, weeksToTarget } from "./macroPlan.ts";
import { locale } from "../../../i18n/index.ts";
import {t} from "../../../i18n/index.ts";
import { useRootScale } from "../../../hooks/useRootScale.ts";

const DAY = 86_400_000;

interface Row { t: number; raw?: number; trend?: number; plan?: number; band?: [number, number] }

const fmt = (n: number) => `${n.toLocaleString("en-GB", { maximumFractionDigits: 1 })} kg`;
const fmtDate = (entry: number) => new Date(entry).toLocaleDateString(locale(), { day: "numeric", month: "short", year: "numeric" });

interface PlanChartProps {
    points: SeriesPoint[]; kgPerWeek: number; weeks: number; targetKg?: number | null;
    /** The day the target is reached. */
    arrival?: Date | null;
    /** How many kg either side is likely, by week from today; none = no band. */
    spread?: number[];
}

const legend = (band: boolean) => [
    { label: t("Your weight"), color: "var(--viz-1)", kind: "line" as const },
    { label: t("Expected"), color: "var(--viz-1)", kind: "dashed" as const },
    ...(band ? [{ label: t("Likely range"), color: "color-mix(in srgb, var(--viz-1) 25%, transparent)" }] : []),
];

/** `null` while it's on its way; `band`: whether a likely range comes with it. */
function PlanChart({ plan, band }: { plan: PlanChartProps | null; band: boolean }) {
    return plan ? <Chart {...plan} /> : <Graph loading label={t("Loading")} legend={legend(band)} />;
}

/**
 * Your weight trend over the recent past, and the plan carried on from where the trend is today, with how far it may
 * end up either side. With a target weight (#193) the plan levels off there.
 */
function Chart({ points, kgPerWeek, weeks, targetKg = null, arrival: day, spread }: PlanChartProps) {
    const rem = useRootScale();
    const [now] = useState(() => Date.now());
    const last = points[points.length - 1];
    const startKg = last.trend;
    const toTarget = targetKg !== null ? weeksToTarget(startKg, kgPerWeek, targetKg) : null;
    const levelsOff = toTarget !== null && toTarget < weeks;
    // A longer plan keeps the last band until its own arrives.
    const eitherSide = (week: number) => spread?.[Math.min(week, spread.length - 1)];
    const rows: Row[] = [
        ...points.map(p => ({ t: p.t, raw: p.raw, trend: p.trend })),
        ...Array.from({ length: weeks + 1 }, (_, week) => {
            const plan = levelsOff && week >= toTarget ? targetKg! : startKg + kgPerWeek * week, kg = eitherSide(week);
            return { t: now + week * 7 * DAY, plan, ...(kg !== undefined ? { band: [plan - kg, plan + kg] as [number, number] } : {}) };
        }),
    ];
    // Hand the trend over to the plan at its last point, so the lines meet.
    rows[points.length - 1].plan = startKg;

    const start = new Date(points[0].t - 3 * DAY);
    const end = new Date(now + weeks * 7 * DAY);
    const spanDays = (end.getTime() - start.getTime()) / DAY;
    const values = rows.flatMap(r => [r.raw, r.trend, r.plan, ...(r.band ?? [])]).filter((v): v is number => v !== undefined);
    const { domain, ticks } = niceAxis(Math.min(...values), Math.max(...values));
    const xTicks = timeTicks(start, end);

    const endKg = levelsOff ? targetKg! : startKg + kgPerWeek * weeks;
    const num = (n: number) => n.toLocaleString("en-GB", { maximumFractionDigits: 1 });
    const either = eitherSide(weeks);
    const likely = either !== undefined ? ` (${num(endKg - either)}–${num(endKg + either)})` : "";
    const arrival = day && targetKg !== null ? formatArrival(day) : null;

    const { rows: drawn, scale, moving } = useEasedChart(rows, { x: [start.getTime(), end.getTime()], y: domain }, "t");
    const shownTicks = xTicks.filter(x => x >= scale.x[0] && x <= scale.x[1]);

    return (
            <Graph legend={legend(!!spread)} rest={{ label: t("Now"), value: num(startKg), unit: "kg" }}
                side={arrival && targetKg !== null
                    ? { label: arrival, value: num(targetKg), unit: `kg${likely}` }
                    : { label: t("In {weeks} weeks", { weeks }), value: num(endKg), unit: `kg${likely}` }}
                label={[t("Weight trend for the last weeks, and the plan from today: {from} to {to} in {weeks} weeks", { from: fmt(startKg), to: fmt(endKg), weeks }), arrival && targetKg !== null ? t("reaching {target} by {arrival}", { target: fmt(targetKg), arrival }) : ""].filter(Boolean).join(", ")}>
                    <ComposedChart data={drawn} margin={{ top: 10 * rem, right: 0, bottom: 0, left: 0 }}>
                        <CartesianGrid vertical={false} stroke="var(--viz-grid)" />
                        <XAxis height={30 * rem} dataKey="t" type="number" scale="time" domain={scale.x} allowDataOverflow={moving} ticks={shownTicks}
                            tickFormatter={(entry: number, i: number) => formatTick(entry, shownTicks[i - 1], spanDays)}
                            tick={AXIS_TICK} tickLine={false} axisLine={false} tickMargin={8 * rem} />
                        <YAxis orientation="right" domain={scale.y} allowDataOverflow={moving} ticks={ticks.filter(y => y >= scale.y[0] && y <= scale.y[1])} tick={AXIS_TICK} tickLine={false} axisLine={false} width={36 * rem} />
                        <Tooltip
                            cursor={{ stroke: "var(--viz-axis)", strokeDasharray: "3 3" }}
                            content={({ active, payload }) => {
                                const r = payload?.[0]?.payload as Row | undefined;
                                if (!active || !r) return null;
                                const rows = [
                                    ...(r.raw !== undefined ? [{ label: t("Weigh-in"), value: fmt(r.raw) }] : []),
                                    ...(r.trend !== undefined ? [{ label: t("Trend"), value: fmt(r.trend), color: "var(--viz-1)" }] : []),
                                    ...(r.plan !== undefined && r.trend === undefined ? [{ label: t("Expected"), value: fmt(r.plan), color: "var(--viz-1)" }] : []),
                                    ...(r.band ? [{ label: t("Likely range"), value: `${num(r.band[0])}–${num(r.band[1])} kg` }] : []),
                                ];
                                return <VizTooltip title={r.t > now ? t("{value} (plan)", { value: fmtDate(r.t) }) : fmtDate(r.t)} rows={rows} />;
                            }}
                        />
                        <Area type="linear" dataKey="band" stroke="none" fill="var(--viz-1)" fillOpacity={0.14} isAnimationActive={false} activeDot={false} />
                        <Line type="linear" dataKey="trend" stroke="var(--viz-1)" strokeWidth={2.25 * rem} strokeLinecap="round"
                            dot={false} activeDot={{ r: 4.5 * rem, fill: "var(--viz-1)", stroke: "var(--viz-surface)", strokeWidth: 2 * rem }} connectNulls={false} isAnimationActive={false} />
                        <Line type="linear" dataKey="plan" stroke="var(--viz-1)" strokeWidth={2 * rem} strokeDasharray="6 5"
                            dot={false} activeDot={false} connectNulls isAnimationActive={false} />
                    </ComposedChart>
            </Graph>
    );
}

export default PlanChart;
