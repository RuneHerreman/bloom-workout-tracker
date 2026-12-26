import { useState } from "react";
import { CartesianGrid, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { AXIS_TICK, VizTooltip } from "../../insights/components/ChartParts.tsx";
import { formatTick, niceAxis, timeTicks } from "../../insights/components/chartAxis.ts";
import ChartReadout from "../../../components/ui/ChartReadout.tsx";
import Legend from "../../../components/ui/Legend.tsx";
import type { SeriesPoint } from "../../insights/bodySeries.ts";
import { arrivalDate, formatArrival, weeksToTarget } from "./macroPlan.ts";
import { locale } from "../../../i18n/index.ts";
import {t} from "../../../i18n/index.ts";
import { useRootScale } from "../../../hooks/useRootScale.ts";

const DAY = 86_400_000;

interface Row { t: number; raw?: number; trend?: number; plan?: number }

const fmt = (n: number) => `${n.toLocaleString("en-GB", { maximumFractionDigits: 1 })} kg`;
const fmtDate = (entry: number) => new Date(entry).toLocaleDateString(locale(), { day: "numeric", month: "short", year: "numeric" });

/**
 * Your weight trend over the recent past, and the plan carried on from where
 * the trend is today: the two lines should point the same way. Weigh-ins are
 * faint dots, so a single heavy morning doesn't read as a change of course.
 * With a target weight (#193) the plan levels off there, and the target is a line of its own.
 */
function PlanChart({ points, kgPerWeek, weeks, targetKg = null }: { points: SeriesPoint[]; kgPerWeek: number; weeks: number; targetKg?: number | null }) {
    const rem = useRootScale();
    const [now] = useState(() => Date.now());
    const last = points[points.length - 1];
    const startKg = last.trend;
    const toTarget = targetKg !== null ? weeksToTarget(startKg, kgPerWeek, targetKg) : null;
    const levelsOff = toTarget !== null && toTarget < weeks;
    const rows: Row[] = [
        ...points.map(p => ({ t: p.t, raw: p.raw, trend: p.trend })),
        { t: now, plan: startKg },
        ...(levelsOff ? [{ t: now + toTarget * 7 * DAY, plan: targetKg! }] : []),
        { t: now + weeks * 7 * DAY, plan: levelsOff ? targetKg! : startKg + kgPerWeek * weeks },
    ];
    // Hand the trend over to the plan at its last point, so the lines meet.
    rows[points.length - 1].plan = startKg;

    const start = new Date(points[0].t - 3 * DAY);
    const end = new Date(now + weeks * 7 * DAY);
    const spanDays = (end.getTime() - start.getTime()) / DAY;
    const values = [...rows.flatMap(r => [r.raw, r.trend, r.plan]), targetKg ?? undefined].filter((v): v is number => v !== undefined);
    const { domain, ticks } = niceAxis(Math.min(...values), Math.max(...values));
    const xTicks = timeTicks(start, end);

    const endKg = levelsOff ? targetKg! : startKg + kgPerWeek * weeks;
    const num = (n: number) => n.toLocaleString("en-GB", { maximumFractionDigits: 1 });
    const arrival = toTarget !== null && targetKg !== null ? formatArrival(arrivalDate(new Date(now), toTarget)) : null;

    return (
        <>
            <ChartReadout rest={{ label: t("Trend now"), value: num(startKg), unit: "kg" }}
                side={arrival && targetKg !== null
                    ? { label: t("Target by {arrival}", { arrival }), value: num(targetKg), unit: "kg" }
                    : { label: t("In {weeks} weeks", { weeks }), value: num(endKg), unit: "kg" }} />
            <div className="viz-chart plan-chart" role="img" aria-label={[t("Weight trend for the last weeks, and the plan from today: {from} to {to} in {weeks} weeks", { from: fmt(startKg), to: fmt(endKg), weeks }), arrival && targetKg !== null ? t("reaching {target} by {arrival}", { target: fmt(targetKg), arrival }) : ""].filter(Boolean).join(", ")}>
                <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart data={rows} margin={{ top: 10 * rem, right: 0, bottom: 0, left: 0 }}>
                        <CartesianGrid vertical={false} stroke="var(--viz-grid)" />
                        <XAxis height={30 * rem} dataKey="t" type="number" scale="time" domain={[start.getTime(), end.getTime()]} ticks={xTicks}
                            tickFormatter={(entry: number, i: number) => formatTick(entry, xTicks[i - 1], spanDays)}
                            tick={AXIS_TICK} tickLine={false} axisLine={false} tickMargin={8 * rem} />
                        <YAxis orientation="right" domain={domain} ticks={ticks} tick={AXIS_TICK} tickLine={false} axisLine={false} width={36 * rem} />
                        <Tooltip
                            cursor={{ stroke: "var(--viz-axis)", strokeDasharray: "3 3" }}
                            content={({ active, payload }) => {
                                const r = payload?.[0]?.payload as Row | undefined;
                                if (!active || !r) return null;
                                const rows = [
                                    ...(r.raw !== undefined ? [{ label: t("Weigh-in"), value: fmt(r.raw) }] : []),
                                    ...(r.trend !== undefined ? [{ label: t("Trend"), value: fmt(r.trend), color: "var(--viz-1)" }] : []),
                                    ...(r.plan !== undefined && r.trend === undefined ? [{ label: t("Plan"), value: fmt(r.plan), color: "var(--viz-axis)" }] : []),
                                ];
                                return <VizTooltip title={r.t > now ? t("{value} (plan)", { value: fmtDate(r.t) }) : fmtDate(r.t)} rows={rows} />;
                            }}
                        />
                        {targetKg !== null && (
                            <ReferenceLine y={targetKg} stroke="var(--viz-2)" strokeWidth={1.5 * rem} strokeDasharray="2 4" ifOverflow="extendDomain" />
                        )}
                        <Line type="linear" dataKey="raw" stroke="none" isAnimationActive={false} activeDot={false}
                            dot={(p: { cx?: number; cy?: number; index?: number }) => p.cx == null || p.cy == null
                                ? <g key={p.index} />
                                : <circle key={p.index} cx={p.cx} cy={p.cy} r={2.25 * rem} fill="var(--viz-surface)" stroke="var(--viz-1)" strokeWidth={1.25 * rem} opacity={0.65} />} />
                        <Line type="linear" dataKey="trend" stroke="var(--viz-1)" strokeWidth={2.25 * rem} strokeLinecap="round"
                            dot={false} activeDot={{ r: 4.5 * rem, fill: "var(--viz-1)", stroke: "var(--viz-surface)", strokeWidth: 2 * rem }} connectNulls={false} isAnimationActive={false} />
                        <Line type="linear" dataKey="plan" stroke="var(--viz-axis)" strokeWidth={2 * rem} strokeDasharray="6 5"
                            dot={false} activeDot={false} connectNulls isAnimationActive={false} />
                    </ComposedChart>
                </ResponsiveContainer>
            </div>
            <Legend items={[
                { label: t("Trend"), color: "var(--viz-1)", kind: "line" },
                { label: t("Weigh-ins"), color: "var(--viz-1)", kind: "reading" },
                { label: t("Plan"), color: "var(--viz-axis)", kind: "dashed" as const },
                ...(targetKg !== null ? [{ label: t("Target"), color: "var(--viz-2)", kind: "dashed" as const }] : []),
            ]} />
        </>
    );
}

export default PlanChart;
