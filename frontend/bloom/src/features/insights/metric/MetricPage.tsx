import LoadFailed from "../../../components/ui/LoadFailed.tsx";
import { retryLoads } from "./useLoad.ts";
import { useCallback, useState, type ReactNode } from "react";
import DayNav from "./DayNav.tsx";
import PeriodNav from "./PeriodNav.tsx";
import { RotateCcw, ZoomIn } from "../../../components/icons/index.tsx";
import ZoomStrip from "../../../components/charts/ZoomStrip.tsx";
import TimeChart from "../../../components/charts/TimeChart.tsx";
import Button from "../../../components/ui/Button.tsx";
import PageHeader from "../../../components/ui/PageHeader.tsx";
import DataTable, { type Columns } from "../../../components/ui/DataTable.tsx";
import Card from "../../../components/ui/Card.tsx";
import EmptyState from "../../../components/ui/EmptyState.tsx";
import CardHeader from "../../../components/ui/CardHeader.tsx";
import StatGrid from "../../../components/ui/StatGrid.tsx";
import ChartReadout from "../../../components/ui/ChartReadout.tsx";
import Legend from "../../../components/ui/Legend.tsx";
import Segmented from "../../../components/general/Segmented.tsx";
import FilterMenu from "../../../components/ui/FilterMenu.tsx";
import { BUCKET_LABEL, bucketLabel, bucketMs, RANGE_LABEL, RANGES, type Bucket, type RangeKey } from "../range.ts";
import type { DataRow, MetricModel } from "./model.ts";
import "../../../assets/css/insights-shared.css";
import ChangeNoiseHint from "../ChangeNoiseHint.tsx";
import "./metric.css";
import {t} from "../../../i18n/index.ts";

interface MetricPageProps {
    title: string;
    model: MetricModel;
    range: RangeKey;
    onRange: (r: RangeKey) => void;
    /** The ranges offered; all of them unless a page has no day view. */
    ranges?: readonly RangeKey[];
    /** The averagings this metric offers for the range. */
    buckets: Bucket[];
    onBucket: (b: Bucket) => void;
    /** The day asked for in the URL (1D). */
    day?: string | null;
    today: string;
    /** Open one day in the 1D view. */
    onDay: (date: string) => void;
    /** W, M, 3M, Y: the window shown, stepped through with the period arrows. */
    window?: { from: string; to: string };
    /** Show the window ending on this day; null = ending today. */
    onWindowEnd?: (end: string | null) => void;
    /** Pick an exercise, a muscle, an activity. */
    picker?: ReactNode;
    /** Under the chart, before the legend (e.g. a Distance / Time / Pace switch). */
    controls?: ReactNode;
    /** A "?" behind the headline's label: how far to trust the number. */
    about?: ReactNode;
    /** A panel of its own, before the facts (e.g. race predictions). */
    children?: ReactNode;
    /** Nothing to measure at all yet: shown in place of the chart, its numbers and its ranges. */
    nothing?: ReactNode;
    /** The page's insight notes (`InsightNotes`): always last, so when they arrive nothing under them moves. */
    insights?: ReactNode;
    /** A chart of its own instead of the time chart (a night's stages); its points are the model's points. */
    chart?: (pick: { selected: number | null; onSelect: (i: number | null) => void; label: string }) => ReactNode;
}

const DATA_ROWS = 14;

/** The Data card: the period and its value, newest first as the model gives them (no sorting: the order is the time). */
const DATA_COLUMNS: Columns<DataRow> = [
    { id: "label", accessorKey: "label", header: t("Period"), enableSorting: false, meta: { primary: true, sub: r => r.sub } },
    { id: "value", accessorKey: "value", header: t("Value"), enableSorting: false, meta: { align: "end" } },
];

/**
 * One metric, MacroFactor-style: the range's average and change on top (a point's value while you scrub), the chart,
 * range and averaging, then what the marks mean, a few facts and the numbers themselves.
 */
/** Charts with at least this many points can zoom (a day of heart rate, a year of weigh-ins); fewer show everything anyway. */
const ZOOM_MIN_POINTS = 48;

function MetricPage({ title, model, range, ranges = RANGES, onRange, buckets, onBucket, day, today, onDay, window: shown, onWindowEnd, picker, controls, about, children, insights, chart, nothing }: MetricPageProps) {
    const [selected, setSelected] = useState<number | null>(null);
    // Zoom: the magnifier opens the strip under the chart on a window; reset closes it. Dragging across the chart with a
    // mouse zooms too, and opens the strip on what you picked.
    const [zoom, setZoom] = useState<[number, number] | null>(null);
    const n = model.points.length;
    // Zoomed far enough in, the chart takes its closer points; the zoom itself stays in the model's.
    const wide = zoom ? zoom[1] - zoom[0] + 1 : Infinity;
    const close = model.closeUps?.filter(c => wide <= c.upTo).at(-1);
    const per = close?.per ?? 1;
    const points = close?.points ?? model.points;
    const onZoom = (z: [number, number] | null) => {
        if (!z) { setZoom(null); return; }
        const [a, b] = [z[0] / per, (z[1] + 1) / per - 1];
        // Never narrower than one of the model's points.
        const from = Math.min(a, Math.max(0, (a + b) / 2));
        setZoom(b < a ? [from, from] : [a, b]);
    };
    const zoomable = !chart && !model.loading && !model.error && !model.empty && n >= ZOOM_MIN_POINTS;
    const zoomButton = !zoomable ? null : zoom
        ? <Button variant="soft" size="sm" iconOnly label={t("Reset zoom")} icon={<RotateCcw size={16} aria-hidden />} onClick={() => setZoom(null)} />
        : <Button variant="ghost" size="sm" iconOnly label={t("Zoom")} icon={<ZoomIn size={16} aria-hidden />}
            onClick={() => setZoom(model.zoomStart ?? [Math.floor(n * 0.75), n - 1])} />;
    const select = useCallback((i: number | null) => setSelected(i), []);

    const headAt = (i: number) => {
        const h = close ? close.pointHeadline(i) : model.pointHeadline(i);
        return { ...h, label: h.label ?? bucketLabel(model.starts[Math.floor(i / per)], model.bucket), diff: h.diff ?? null };
    };
    const isDay = range === "1D";
    // 1D on one value a day: the asked day is the window's last point, else the latest one with a value.
    const focus = isDay && !model.day && !model.loading && model.points.length
        ? (day ? model.points.length - 1 : lastWithData(model)) : null;
    const shownDay = model.day ?? (focus != null ? model.starts[focus] : day ?? today);
    const average = model.summary.label.startsWith("Average")
        ? { label: t("31-day average"), value: `${model.summary.value}${model.summary.unit ? ` ${model.summary.unit}` : ""}`, tone: "neutral" as const } : null;
    const rest = focus != null ? { ...headAt(focus), diff: headAt(focus).diff ?? average } : model.summary;
    const point = selected != null && points[selected] ? headAt(selected) : null;
    const head = point ?? rest;
    const daily = !isDay && model.bucket === "Day";
    const openDay = (r: DataRow) => r.day ?? (daily && /^\d{4}-\d{2}-\d{2}$/.test(r.key) ? r.key : null);

    return (
        <div className="metric-page">
            <PageHeader title={title} back={{ to: "/insights", label: t("Insights") }} />
            <div className="page-body reading metric-body">
                {picker}

                {nothing ? <Card>{nothing}</Card> : <Card as="section" className="metric-panel metric-main" aria-label={t("{title} chart", { title })}>
                    <div aria-live="polite">
                        <ChartReadout rest={{ ...rest, hint: about }} hovered={point ? head : null}
                            side={head.diff ? { ...head.diff, tone: head.diff.tone === "neutral" ? undefined : head.diff.tone, hint: point ? undefined : <ChangeNoiseHint clear={model.changeClear} /> } : undefined} />
                    </div>

                    {isDay && <DayNav day={shownDay} today={today} onDay={onDay} extra={zoomButton} />}
                    {!isDay && shown && onWindowEnd && <PeriodNav range={range} from={shown.from} to={shown.to} today={today} onEnd={onWindowEnd} extra={zoomButton} />}
                    {!isDay && !(shown && onWindowEnd) && zoomButton && <div className="metric-day"><span /><span /><span className="metric-day-end">{zoomButton}</span></div>}

                    {model.error ? <div className="metric-empty"><LoadFailed onRetry={retryLoads}>{t("Couldn't load this.")}</LoadFailed></div>
                        : model.loading ? <div className="metric-chart-skeleton skeleton" aria-label={t("Loading")} />
                        : model.empty ? <div className="metric-empty"><EmptyState ghost="chart">{model.empty}</EmptyState></div>
                        : chart ? chart({ selected, onSelect: select, label: t("{title}. Use the arrow keys to read each part.", { title }) })
                        : (
                            <TimeChart points={points} span={(model.span ?? bucketMs(model.bucket)) / per} series={close ? model.series.map(s => ({ ...s, gaps: close.bridge })) : model.series} target={model.target} refBand={model.refBand}
                                invert={model.invert} fromZero={model.fromZero} axis={model.axis} hideValues={model.hideValues} selected={selected} onSelect={select}
                                focus={focus} ticks={model.ticks} activities={model.activities} pointLabel={model.ticks ? (i => headAt(i).label) : undefined} moment={model.moment} tickSteps={close?.tickSteps}
                                dataKey={model.closeUps ? `${model.day}:${n}` : undefined} zoom={zoom && close ? [zoom[0] * per, (zoom[1] + 1) * per - 1] : zoom} onZoom={onZoom} onOpen={daily ? (i => onDay(model.starts[i])) : undefined}
                                label={t("{title}, {value}. Use the arrow keys to read each point.", { title, value: BUCKET_LABEL[model.bucket].toLowerCase() })} />
                        )}
                    {zoomable && zoom && model.series[0] && (
                        <ZoomStrip points={model.points} valueKey={model.series[0].key} view={zoom} onView={setZoom}
                            labelOf={i => model.moment?.(i) ?? headAt(i).label} endLabelOf={model.moment && (i => model.moment!(i + 1))}
                            activities={model.activities} step={model.zoomStep ?? 1}
                            min={Math.max(3, (model.zoomStep ?? 1) * 2)} />
                    )}

                    {model.legend.length > 0 && (
                        <Legend items={model.legend.map(l => ({ label: l.label, color: l.color, kind: l.kind === "target" ? "dashed" as const : l.kind, hint: l.note }))} />
                    )}

                    {/* One tray: the range, and (when there's a choice) the averaging behind a divider. */}
                    <div className="metric-range-tray">
                        <Segmented label={t("Range")} options={ranges.map(r => ({ value: r, label: RANGE_LABEL[r] }))} value={range} onChange={onRange} fill />
                        {buckets.length > 1 && buckets.includes(model.bucket) && <BucketMenu buckets={buckets} value={model.bucket} onChange={onBucket} />}
                    </div>
                    {controls && <div className="metric-extra">{controls}</div>}
                </Card>}

                {children}

                {(model.facts.length > 0 || model.factGroups?.length) && (
                    <Card as="section" className="metric-panel" aria-label={t("Insights")}>
                        <CardHeader title={t("Insights")} />
                        {model.factGroups?.length ? <StatGrid groups={model.factGroups} /> : <StatGrid stats={model.facts.map(f => ({ label: f.label, value: f.value }))} />}
                    </Card>
                )}

                {model.rows.length > 0 && (
                    <Card as="section" className="metric-panel" aria-label={t("Data")}>
                        <CardHeader title={t("Data")} />
                        <DataTable label={t("{title} data", { title })} columns={DATA_COLUMNS} data={model.rows} getRowId={r => r.key}
                            density="compact" pageSize={DATA_ROWS}
                            onRowClick={model.rows.some(r => r.onOpen || openDay(r))
                                ? (r => { const d = openDay(r); if (r.onOpen) r.onOpen(); else if (d) onDay(d); }) : undefined} />
                    </Card>
                )}

                {insights}
            </div>
        </div>
    );
}

/** The newest point that has a value. */
function lastWithData(m: MetricModel) {
    for (let i = m.points.length - 1; i >= 0; i--)
        if (m.series.some(s => m.points[i].values[s.key] != null && (s.kind !== "bars" || m.points[i].values[s.key] !== 0))) return i;
    return m.points.length - 1;
}

/** Averaging: the kit's single-choice filter menu (a popover wider, a bottom sheet on a phone). */
function BucketMenu({ buckets, value, onChange }: { buckets: Bucket[]; value: Bucket; onChange: (b: Bucket) => void }) {
    return (
        <FilterMenu single look="tray" label={t("Averaging")} icon={null} options={buckets.map(b => ({ value: b, label: BUCKET_LABEL[b] }))}
            selected={[value]} onChange={v => v[0] && onChange(v[0])} />
    );
}

export default MetricPage;
