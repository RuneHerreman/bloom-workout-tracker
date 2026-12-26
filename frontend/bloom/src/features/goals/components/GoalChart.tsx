import { Bar, CartesianGrid, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Scatter, Tooltip, XAxis, YAxis } from "recharts";
import { AXIS_TICK, VizTooltip } from "../../insights/components/ChartParts.tsx";
import { formatTick, niceAxis, timeTicks } from "../../insights/components/chartAxis.ts";
import type { GoalData } from "../api.ts";
import { formatGoalDate, formatValue, isPeriodic, periodWord } from "../goalText.ts";
import {t} from "../../../i18n/index.ts";
import { useRootScale } from "../../../hooks/useRootScale.ts";

const DAY = 86_400_000;
const at = (date: string) => { const [y, m, d] = date.split("-").map(Number); return new Date(y, m - 1, d).getTime(); };

interface Point { t: number; date: string; value?: number; trend?: number | null; ahead?: number }

/** What was logged, the trend through it, the target and, dashed, where the trend gets there. Totals per week or month as bars. */
function GoalChart({ goal, title }: { goal: GoalData; title: string }) {
    const rem = useRootScale();
    const progress = goal.progress!;
    const bars = isPeriodic(goal.kind);
    const points: Point[] = progress.points.map(p => ({ ...p, t: at(p.date) }));
    const end = points.at(-1);
    const ahead = !bars && end?.trend != null && progress.projectedOn && at(progress.projectedOn) > end.t;
    if (ahead) {
        end.ahead = end.trend!;
        points.push({ t: at(progress.projectedOn!), date: progress.projectedOn!, ahead: goal.target });
    }

    const first = points[0].t, last = points.at(-1)!.t;
    const pad = bars ? 15 * DAY : DAY;
    const spanDays = Math.max(1, (last - first) / DAY);
    const values = [goal.target, ...points.flatMap(p => [p.value, p.trend]).filter((v): v is number => v != null)];
    const lo = Math.min(...values), hi = Math.max(...values);
    const room = Math.max((hi - lo) * 0.08, hi * 0.005);
    const { domain, ticks } = niceAxis(bars ? 0 : lo - room, hi + room);
    const xTicks = timeTicks(new Date(first), new Date(last));
    const dense = points.length > 60;

    return (
        <>
            <div className="viz-chart goal-chart" role="img"
                aria-label={[`${title}: ${bars ? t("total per {period} and target", { period: periodWord(goal.kind) }) : t("trend and target")}`, ahead ? t("projected for {date}", { date: formatGoalDate(progress.projectedOn!) }) : null].filter(Boolean).join(", ")}>
                <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart data={points} margin={{ top: 12 * rem, right: 12 * rem, bottom: 0, left: 0 }}>
                        <CartesianGrid vertical={false} stroke="var(--viz-grid)" />
                        <XAxis
                            height={30 * rem}
                            dataKey="t"
                            type="number"
                            scale="time"
                            domain={[first - pad, last + pad]}
                            ticks={xTicks}
                            tickFormatter={(entry: number, i: number) => formatTick(entry, xTicks[i - 1], spanDays)}
                            tick={AXIS_TICK}
                            tickLine={false}
                            axisLine={false}
                            tickMargin={8 * rem}
                        />
                        <YAxis
                            domain={domain}
                            ticks={ticks}
                            allowDataOverflow
                            tickFormatter={(v: number) => (goal.kind === "Frequency" ? String(v) : formatValue(goal.kind, v))}
                            tick={AXIS_TICK}
                            tickLine={false}
                            axisLine={false}
                            width={58 * rem}
                        />
                        <Tooltip
                            cursor={{ stroke: "var(--viz-axis)", strokeDasharray: "3 3" }}
                            content={({ active, payload }) => {
                                const p = payload?.[0]?.payload as Point | undefined;
                                if (!active || !p) return null;
                                const day = formatGoalDate(p.date);
                                return p.value == null
                                    ? <VizTooltip title={day} rows={[{ label: t("Projected"), value: formatValue(goal.kind, goal.target) }]} />
                                    : <VizTooltip
                                        title={bars ? `${goal.kind === "Frequency" ? t("Week of") : t("Month from")} ${day}` : day}
                                        rows={[
                                            { label: bars ? t("Total") : t("Logged"), value: formatValue(goal.kind, p.value), color: bars ? "var(--viz-1)" : "var(--viz-axis)" },
                                            ...(p.trend == null ? [] : [{ label: t("Trend"), value: formatValue(goal.kind, p.trend), color: "var(--viz-1)" }]),
                                        ]}
                                    />;
                            }}
                        />
                        <ReferenceLine y={goal.target} stroke="var(--viz-goal)" strokeDasharray="4 4" />
                        {bars
                            ? <Bar dataKey="value" fill="var(--viz-1)" maxBarSize={22 * rem} radius={[2, 2, 0, 0]} isAnimationActive={false} />
                            : <Scatter
                                dataKey="value"
                                isAnimationActive={false}
                                shape={(props: { cx?: number; cy?: number; payload?: Point }) =>
                                    props.cx == null || props.cy == null || props.payload?.value == null ? <g /> : (
                                        <circle cx={props.cx} cy={props.cy} r={(dense ? 2 : 3) * rem} fill="var(--viz-axis)" fillOpacity={dense ? 0.45 : 0.7} />
                                    )}
                            />}
                        {!bars && <Line type="linear" dataKey="trend" stroke="var(--viz-1)" strokeWidth={2.25 * rem} dot={points.length === 1} isAnimationActive={false}
                            activeDot={{ r: 4.5 * rem, fill: "var(--viz-1)", stroke: "var(--viz-surface)", strokeWidth: 2 * rem }} />}
                        {ahead && <Line type="linear" dataKey="ahead" stroke="var(--viz-1)" strokeWidth={1.5 * rem} strokeDasharray="5 4" dot={false} activeDot={false} isAnimationActive={false} />}
                    </ComposedChart>
                </ResponsiveContainer>
            </div>
            <ul className="trend-legend">
                {bars
                    ? <li><span className="trend-key goal-key-bar" aria-hidden />{t("Total per {value}", { value: periodWord(goal.kind) })}</li>
                    : <>
                        <li><span className="trend-key body-key-raw" aria-hidden />{t("Logged")}</li>
                        <li><span className="trend-key trend-key-series plain" aria-hidden />{t("Trend")}</li>
                    </>}
                {ahead && <li><span className="trend-key trend-key-record" aria-hidden />{t("If it goes on like this")}</li>}
                <li><span className="trend-key goal-key-target" aria-hidden />{t("Target")}</li>
            </ul>
        </>
    );
}

export default GoalChart;
