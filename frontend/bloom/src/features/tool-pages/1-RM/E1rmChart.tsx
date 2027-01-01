import { useMemo, useState } from "react";
import { CartesianGrid, ComposedChart, Line, Tooltip, XAxis, YAxis } from "recharts";
import { AXIS_TICK, VizTooltip } from "../../insights/components/ChartParts.tsx";
import { formatTick, niceAxis, timeTicks } from "../../insights/components/chartAxis.ts";
import { round1 } from "../../../utils/bodyMath.ts";
import Graph from "../../../components/charts/Graph.tsx";
import { useEasedChart } from "../../../components/charts/motion.ts";
import type { BestSet } from "./liftHistory.ts";
import { RANGES, type RangeKey } from "./ranges.ts";
import { locale } from "../../../i18n/index.ts";
import {t} from "../../../i18n/index.ts";
import { useRootScale } from "../../../hooks/useRootScale.ts";

const DAY = 86_400_000;
/** How quickly the trend follows new sessions: low enough that one light day barely moves it. */
const ALPHA = 0.3;

interface Row { t: number; value: number; trend: number; best: number; record: boolean; set: BestSet }

const fmtDate = (d: string) => new Date(d).toLocaleDateString(locale(), { day: "numeric", month: "short", year: "numeric" });
const fmtSet = (s: BestSet) => `${round1(s.weightKg)} kg × ${s.reps}${s.rir ? ` @ ${s.rir} RIR` : ""}`;

const legend = () => [
    { label: t("Trend"), color: "var(--viz-1)", kind: "line" as const },
    { label: t("Session best"), color: "var(--viz-1)", kind: "reading" as const },
    { label: t("Record"), color: "var(--chart-2)", kind: "dot" as const },
];

interface E1rmChartProps { sessions: BestSet[]; range: RangeKey; name: string }

/** `null` while the log is on its way. */
function E1rmChart({ lift }: { lift: E1rmChartProps | null }) {
    return lift ? <History {...lift} /> : <Graph loading label={t("Loading")} legend={legend()} />;
}

/**
 * Estimated 1RM per session, read for its direction rather than its noise: each
 * session is a faint dot, the smoothed trend and your record so far carry the line.
 * Smoothing and records run over all sessions, so a short range starts warm.
 */
function History({ sessions, range, name }: E1rmChartProps) {
    const [now] = useState(() => Date.now());
    const rows = useMemo(() => {
        const all: Row[] = [];
        let trend = 0, best = 0;
        for (let i = 0; i < sessions.length; i++) {
            const s = sessions[i];
            trend = i === 0 ? s.e1rm : trend + ALPHA * (s.e1rm - trend);
            const record = s.e1rm > best + 0.05;
            if (record) best = s.e1rm;
            all.push({ t: new Date(s.date).getTime(), value: round1(s.e1rm), trend: round1(trend), best: round1(best), record, set: s });
        }
        const days = RANGES.find(r => r.key === range)!.days;
        const from = now - days * DAY;
        return all.filter(r => r.t >= from);
    }, [sessions, range, now]);

    if (rows.length < 2) {
        return <Graph label={name} legend={legend()} empty={t("Not enough sessions in this range.")} rest={{ label: t("Trend now"), value: "—" }} />;
    }
    return <Drawn rows={rows} now={now} name={name} />;
}

function Drawn({ rows, now, name }: { rows: Row[]; now: number; name: string }) {
    const rem = useRootScale();
    const start = new Date(rows[0].t - 7 * DAY);
    const end = new Date(now);
    const spanDays = (end.getTime() - start.getTime()) / DAY;
    const values = rows.flatMap(r => [r.value, r.best]);
    const { domain, ticks } = niceAxis(Math.min(...values), Math.max(...values));
    const xTicks = timeTicks(start, end);

    const lastRow = rows[rows.length - 1];

    const { rows: drawn, scale, moving } = useEasedChart(rows, { x: [start.getTime(), end.getTime()], y: domain }, "t");
    const shownTicks = xTicks.filter(x => x >= scale.x[0] && x <= scale.x[1]);

    return (
            <Graph legend={legend()} rest={{ label: t("Trend now"), value: String(lastRow.trend), unit: "kg" }}
                side={{ label: t("Record"), value: String(lastRow.best), unit: "kg" }}
                label={t("{name}: estimated 1RM per session, with trend and record", { name })}>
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
                                return active && r ? (
                                    <VizTooltip title={fmtDate(r.set.date)} rows={[
                                        { label: t("Session best"), value: `${r.value} kg`, color: "var(--viz-1)" },
                                        { label: t("From set"), value: fmtSet(r.set) },
                                        { label: t("Trend"), value: `${r.trend} kg` },
                                        ...(r.record ? [{ label: t("New record"), value: "★" }] : []),
                                    ]} />
                                ) : null;
                            }}
                        />
                        <Line type="linear" dataKey="value" stroke="none" isAnimationActive={false} activeDot={false}
                            dot={(p: { cx?: number; cy?: number; index?: number; payload?: Row }) => {
                                if (p.cx == null || p.cy == null || !p.payload) return <g key={p.index} />;
                                return p.payload.record
                                    ? <circle key={p.index} cx={p.cx} cy={p.cy} r={4 * rem} fill="var(--chart-2)" stroke="var(--viz-surface)" strokeWidth={2 * rem} />
                                    : <circle key={p.index} cx={p.cx} cy={p.cy} r={2.25 * rem} fill="var(--viz-surface)" stroke="var(--viz-1)" strokeWidth={1.25 * rem} opacity={0.65} />;
                            }} />
                        <Line type="linear" dataKey="trend" stroke="var(--viz-1)" strokeWidth={2.25 * rem} strokeLinecap="round"
                            dot={false} activeDot={{ r: 4.5 * rem, fill: "var(--viz-1)", stroke: "var(--viz-surface)", strokeWidth: 2 * rem }} isAnimationActive={false} />
                    </ComposedChart>
            </Graph>
    );
}

export default E1rmChart;
