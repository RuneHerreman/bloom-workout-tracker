import EmptyState from "../../../components/ui/EmptyState.tsx";
import { useNavigate } from "react-router-dom";
import { Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import MoreLink from "../../../components/ui/MoreLink.tsx";
import { strengthPath } from "../../insights/metrics.ts";
import Card from "../../../components/ui/Card.tsx";
import CardHeader from "../../../components/ui/CardHeader.tsx";
import Skeleton from "../../../components/general/Skeleton.tsx";
import { VizTooltip } from "../../insights/components/ChartParts.tsx";
import type { KeyLift, LiftPoint } from "../transforms.ts";
import { locale } from "../../../i18n/index.ts";
import {t} from "../../../i18n/index.ts";
import { useRootScale } from "../../../hooks/useRootScale.ts";

/** Rows of the table (the most-trained lifts); a skeleton is as tall as a full table. */
const LIFT_ROWS = 3;
const fmtKg = (v: number) => `${Math.round(v * 10) / 10} kg`;
const fmtDay = (d: string | number) => new Date(d).toLocaleDateString(locale(), { day: "numeric", month: "short" });
const fmtMonth = (d: string) => new Date(d).toLocaleDateString(locale(), { month: "short", year: "numeric" });

/** Heaviest set per session over six months; the record shows as a dashed line when it's in reach. */
function LiftChart({ lift }: { lift: KeyLift }) {
    const rem = useRootScale();
    const values = lift.points.map(p => p.value);
    const lo = Math.min(...values), recentHi = Math.max(...values);
    // A record far above recent training would flatten the line; then it stays in the record column only.
    const showRecord = lift.record.weight <= recentHi * 1.25;
    const hi = showRecord ? Math.max(lift.record.weight, recentHi) : recentHi;
    const pad = Math.max(1, (hi - lo) * 0.12);
    return (
        <div className="lift-chart">
            <ResponsiveContainer width="100%" height="100%">
                <LineChart data={lift.points} margin={{ top: 4 * rem, right: 4 * rem, bottom: 4 * rem, left: 4 * rem }}>
                    <XAxis dataKey="t" type="number" scale="time" domain={["dataMin", "dataMax"]} hide />
                    <YAxis domain={[Math.max(0, lo - pad), hi + pad]} hide />
                    {showRecord && <ReferenceLine y={lift.record.weight} stroke="var(--viz-1)" strokeOpacity={0.5} strokeDasharray="3 3" />}
                    <Tooltip
                        cursor={{ stroke: "var(--viz-axis)", strokeDasharray: "3 3" }}
                        wrapperStyle={{ zIndex: 5 }}
                        content={({ active, payload }) => {
                            const p = payload?.[0]?.payload as LiftPoint | undefined;
                            return active && p ? (
                                <VizTooltip
                                    title={fmtDay(p.t)}
                                    rows={[
                                        { label: t("Heaviest set"), value: `${fmtKg(p.value)} × ${p.reps}`, color: "var(--viz-1)" },
                                        ...(p.record ? [{ label: t("New record"), value: "★" }] : []),
                                    ]}
                                />
                            ) : null;
                        }}
                    />
                    <Line
                        type="linear"
                        dataKey="value"
                        stroke="var(--viz-1)"
                        strokeWidth={2 * rem}
                        strokeLinejoin="round"
                        isAnimationActive={false}
                        activeDot={{ r: 3.5 * rem, fill: "var(--viz-1)", stroke: "var(--viz-surface)", strokeWidth: 1.5 * rem }}
                        dot={(props: { cx?: number; cy?: number; index?: number; payload?: LiftPoint }) =>
                            props.payload?.record && props.cx != null && props.cy != null
                                ? <circle key={props.index} cx={props.cx} cy={props.cy} r={2.5 * rem} fill="var(--viz-1)" />
                                : <g key={props.index} />}
                    />
                </LineChart>
            </ResponsiveContainer>
        </div>
    );
}

/** One row per lift: name, six-month line, last session, record. */
function KeyLiftsWidget({ lifts, loading }: { lifts: KeyLift[]; loading?: boolean }) {
    const navigate = useNavigate();
    const open = (id: string) => navigate(strengthPath(id, "heaviest"));

    return (
        <Card className="key-lifts-widget" aria-busy={loading || undefined}>
            <CardHeader
                title={t("Key lifts")}
                subtitle={t("Last 6 months")}
                action={<MoreLink to={strengthPath(null, "heaviest")}>{t("All lifts")}</MoreLink>}
            />
            {loading ? <Skeleton height={`${LIFT_ROWS * 3.75 + 1.5}rem`} radius="var(--radius-md)" />
                : lifts.length === 0
                    ? <EmptyState ghost="rows">{t("Train a lift twice")}</EmptyState>
                    : (
                        <div className="lift-table" role="table" aria-label={t("Key lifts")}>
                            <div className="lift-row lift-row-head" role="row">
                                <span role="columnheader">{t("Lift")}</span>
                                <span role="columnheader">{t("Last 6 months")}</span>
                                <span role="columnheader" className="num">{t("Last session")}</span>
                                <span role="columnheader" className="num">{t("Record")}</span>
                            </div>
                            {lifts.map(l => (
                                <div
                                    key={l.id}
                                    className="lift-row"
                                    role="row"
                                    tabIndex={0}
                                    onClick={() => open(l.id)}
                                    onKeyDown={e => e.key === "Enter" && open(l.id)}
                                >
                                    <span role="cell" className="lift-name-cell">
                                        <span className="lift-name">{l.name}</span>
                                        <span className="lift-sub">{t("{sessions} sessions", { sessions: l.sessions })}</span>
                                    </span>
                                    <span role="cell"><LiftChart lift={l} /></span>
                                    <span role="cell" className="num">
                                        <span className="lift-strong">{fmtKg(l.last.weight)} <span className="lift-sub">× {l.last.reps}</span></span>
                                        <span className="lift-sub">{fmtDay(l.last.date)}</span>
                                    </span>
                                    <span role="cell" className="num">
                                        <span className="lift-strong">
                                            {l.lastWasRecord && <span className="lift-star" title={t("Set in your last session")}>★ </span>}
                                            {fmtKg(l.record.weight)}
                                        </span>
                                        <span className="lift-sub">{fmtMonth(l.record.date)}</span>
                                    </span>
                                </div>
                            ))}
                        </div>
                    )}
        </Card>
    );
}

export default KeyLiftsWidget;
