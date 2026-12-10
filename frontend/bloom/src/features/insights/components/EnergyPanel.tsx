import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Bar, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { ExpenditureData } from "../../food/types.ts";
import { useFeature, usePreferences } from "../../../context/PreferencesContext.tsx";
import { localToday } from "../../body/api.ts";
import { getExpenditure } from "../../food/api.ts";
import { localTime } from "../bodySeries.ts";
import type { Range } from "../analysis.ts";
import { AXIS_TICK, VizTooltip } from "./ChartParts.tsx";
import { formatTick, niceAxis, timeTicks } from "./chartAxis.ts";

const DAY = 86_400_000;
const kcal = (v: number) => Math.round(v).toLocaleString("en-GB");
const kg = (v: number) => (Math.round(v * 10) / 10).toLocaleString("en-GB");
const fmtWeek = (t: number) => `Week of ${new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}`;

interface WeekPoint { t: number; intake: number | null; expenditure: number | null; imported: number | null; trend: number | null; days: number }

/** How many weeks the period covers (at least four, so a short period still shows a direction). */
function weeksFor(range: Range): number {
    return Math.min(104, Math.max(4, Math.ceil((range.end.getTime() - range.start.getTime()) / (7 * DAY)) + 1));
}

/**
 * Energy balance (#110): weekly average intake (complete days), the expenditure estimate (with MacroFactor's imported one
 * dashed, #127) and the weight trend on one time axis. Hidden with Nutrition or Expenditure estimate off; Hide sensitive numbers leaves a note instead.
 */
function EnergyPanel({ range }: { range: Range }) {
    const nutritionOn = useFeature("nutrition");
    const { preferences } = usePreferences();
    const on = nutritionOn && preferences.feedback.expenditureEstimate;
    const hideNumbers = preferences.privacy.hideSensitiveNumbers;
    const weeks = weeksFor(range);
    const [data, setData] = useState<{ weeks: number; value: ExpenditureData | null } | null>(null);
    const [failed, setFailed] = useState(false);

    useEffect(() => {
        if (!on || hideNumbers) return;
        let live = true;
        getExpenditure(localToday(), weeks)
            .then(value => { if (live) { setData({ weeks, value }); setFailed(false); } })
            .catch(() => { if (live) setFailed(true); });
        return () => { live = false; };
    }, [on, hideNumbers, weeks]);

    const points: WeekPoint[] = useMemo(() => (data?.value?.weeks ?? []).map(w => ({
        t: localTime(w.weekStart), intake: w.intakeKcal, expenditure: w.expenditureKcal, imported: w.importedKcal ?? null, trend: w.trendKg, days: w.completeDays,
    })), [data]);

    if (!on) return null;

    const head = (
        <header className="panel-head">
            <h2 className="panel-title">Energy balance</h2>
            <p className="panel-desc">Weekly average intake, expenditure and weight trend</p>
        </header>
    );
    if (hideNumbers) {
        return <section className="panel">{head}<p className="viz-empty">Hidden: Hide sensitive numbers is on in <Link to="/settings">settings</Link>.</p></section>;
    }
    if (failed && !data) return <section className="panel">{head}<p className="viz-empty">Couldn't load your energy balance.</p></section>;
    if (!data) return <section className="panel energy-panel">{head}<div className="viz-chart energy-chart" aria-hidden /></section>;

    const e = data.value;
    const hasImported = points.some(p => p.imported !== null);
    const hasData = hasImported || points.some(p => p.intake !== null);
    if (!e || !hasData) {
        return (
            <section className="panel">
                {head}
                <p className="viz-empty">No complete food days in these weeks. Log food on the <Link to="/food">Food page</Link> to see intake against expenditure.</p>
            </section>
        );
    }

    const from = new Date(points[0].t);
    const end = new Date(points[points.length - 1].t + 6 * DAY);
    const spanDays = (end.getTime() - from.getTime()) / DAY;
    const xTicks = timeTicks(from, end);
    const energy = points.flatMap(p => [p.intake, p.expenditure, p.imported]).filter((v): v is number => v !== null);
    const kcalAxis = niceAxis(Math.min(...energy) * 0.9, Math.max(...energy) * 1.05);
    const weights = points.map(p => p.trend).filter((v): v is number => v !== null);
    const kgAxis = weights.length ? niceAxis(Math.min(...weights) - 1, Math.max(...weights) + 1) : null;

    return (
        <section className="panel energy-panel">
            {head}
            <dl className="records">
                <div>
                    <dt>Expenditure now</dt>
                    <dd>~{kcal(e.kcal)} kcal</dd>
                    <dd className="record-note">{e.quality === "Imported" ? "starting from your MacroFactor estimate" : e.quality === "Formula" ? `formula, ${e.reason ?? "needs more data"}` : `how sure: ${e.quality.toLowerCase()}`}</dd>
                </div>
            </dl>
            <div className="viz-chart energy-chart" role="img"
                aria-label={`Weekly average intake, expenditure${hasImported ? ", MacroFactor's expenditure" : ""} and weight trend over the last ${points.length} weeks`}>
                <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart data={points} margin={{ top: 12, right: 0, bottom: 0, left: 0 }}>
                        <CartesianGrid vertical={false} stroke="var(--viz-grid)" />
                        <XAxis dataKey="t" type="number" scale="time" domain={[from.getTime() - 3 * DAY, end.getTime()]} ticks={xTicks}
                            tickFormatter={(t: number, i: number) => formatTick(t, xTicks[i - 1], spanDays)}
                            tick={AXIS_TICK} tickLine={false} axisLine={false} tickMargin={8} />
                        <YAxis yAxisId="kcal" domain={kcalAxis.domain} ticks={kcalAxis.ticks} allowDataOverflow tickFormatter={kcal}
                            tick={AXIS_TICK} tickLine={false} axisLine={false} width={44} />
                        {kgAxis && (
                            <YAxis yAxisId="kg" orientation="right" domain={kgAxis.domain} ticks={kgAxis.ticks} allowDataOverflow
                                tickFormatter={kg} tick={AXIS_TICK} tickLine={false} axisLine={false} width={36} />
                        )}
                        <Tooltip
                            cursor={{ fill: "var(--viz-cursor)" }}
                            content={({ active, payload }) => {
                                const p = payload?.[0]?.payload as WeekPoint | undefined;
                                return active && p ? (
                                    <VizTooltip
                                        title={fmtWeek(p.t)}
                                        rows={[
                                            { label: `Intake (${p.days} complete ${p.days === 1 ? "day" : "days"})`, value: p.intake === null ? "—" : `${kcal(p.intake)} kcal`, color: "var(--viz-2)" },
                                            { label: "Expenditure", value: p.expenditure === null ? "—" : `${kcal(p.expenditure)} kcal`, color: "var(--viz-1)" },
                                            ...(p.imported === null ? [] : [{ label: "MacroFactor", value: `${kcal(p.imported)} kcal`, color: "var(--viz-1)" }]),
                                            { label: "Weight trend", value: p.trend === null ? "—" : `${kg(p.trend)} kg`, color: "var(--viz-axis)" },
                                        ]}
                                    />
                                ) : null;
                            }}
                        />
                        <Bar yAxisId="kcal" dataKey="intake" fill="var(--viz-2)" fillOpacity={0.55} radius={[3, 3, 0, 0]} maxBarSize={18} isAnimationActive={false} />
                        <Line yAxisId="kcal" type="monotone" dataKey="expenditure" stroke="var(--viz-1)" strokeWidth={2} dot={false}
                            connectNulls isAnimationActive={false} />
                        {hasImported && (
                            <Line yAxisId="kcal" type="monotone" dataKey="imported" stroke="var(--viz-1)" strokeWidth={2}
                                strokeDasharray="5 4" dot={{ className: "energy-imported-dot", r: 2, fill: "var(--viz-1)", strokeWidth: 0 }} isAnimationActive={false} />
                        )}
                        {kgAxis && (
                            <Line yAxisId="kg" type="monotone" dataKey="trend" stroke="var(--viz-axis)" strokeWidth={1.5} strokeDasharray="4 3"
                                dot={false} connectNulls isAnimationActive={false} />
                        )}
                    </ComposedChart>
                </ResponsiveContainer>
            </div>
            <ul className="trend-legend">
                <li><span className="trend-key energy-key-intake" aria-hidden />Intake, kcal</li>
                <li><span className="trend-key trend-key-series plain" aria-hidden />Expenditure, kcal</li>
                {hasImported && <li><span className="trend-key energy-key-imported" aria-hidden />MacroFactor, kcal</li>}
                {kgAxis && <li><span className="trend-key energy-key-trend" aria-hidden />Weight trend, kg (right)</li>}
            </ul>
        </section>
    );
}

export default EnergyPanel;
