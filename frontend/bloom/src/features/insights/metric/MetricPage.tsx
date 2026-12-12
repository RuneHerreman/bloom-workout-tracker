import { useCallback, useState, type ReactNode } from "react";
import TimeChart from "../../../components/charts/TimeChart.tsx";
import PageHeader from "../../../components/ui/PageHeader.tsx";
import DataTable, { type Columns } from "../../../components/ui/DataTable.tsx";
import Card from "../../../components/ui/Card.tsx";
import CardHeader from "../../../components/ui/CardHeader.tsx";
import StatGrid from "../../../components/ui/StatGrid.tsx";
import ChartReadout from "../../../components/ui/ChartReadout.tsx";
import Legend from "../../../components/ui/Legend.tsx";
import Segmented from "../../../components/general/Segmented.tsx";
import FilterMenu from "../../../components/ui/FilterMenu.tsx";
import { BUCKET_LABEL, bucketLabel, bucketMs, RANGES, type Bucket, type RangeKey } from "../range.ts";
import type { DataRow, MetricModel } from "./model.ts";
import "../../../assets/css/insights-shared.css";
import "./metric.css";

interface MetricPageProps {
    title: string;
    model: MetricModel;
    range: RangeKey;
    onRange: (r: RangeKey) => void;
    /** The averagings this metric offers for the range. */
    buckets: Bucket[];
    onBucket: (b: Bucket) => void;
    /** Pick an exercise, a muscle, an activity. */
    picker?: ReactNode;
    /** Under the chart, before the legend (e.g. a Distance / Time / Pace switch). */
    controls?: ReactNode;
    /** A panel of its own, before the facts (e.g. race predictions). */
    children?: ReactNode;
}

const DATA_ROWS = 14;

/** The Data card: the period and its value, newest first as the model gives them (no sorting: the order is the time). */
const DATA_COLUMNS: Columns<DataRow> = [
    { id: "label", accessorKey: "label", header: "Period", enableSorting: false, meta: { primary: true, sub: r => r.sub } },
    { id: "value", accessorKey: "value", header: "Value", enableSorting: false, meta: { align: "end" } },
];

/**
 * One metric, MacroFactor-style: the range's average and change on top (a point's value while you scrub), the chart,
 * range and averaging, then what the marks mean, a few facts and the numbers themselves.
 */
function MetricPage({ title, model, range, onRange, buckets, onBucket, picker, controls, children }: MetricPageProps) {
    const [selected, setSelected] = useState<number | null>(null);
    const select = useCallback((i: number | null) => setSelected(i), []);

    const point = selected != null && model.starts[selected] ? model.pointHeadline(selected) : null;
    const head = point
        ? { ...point, label: point.label ?? bucketLabel(model.starts[selected!], model.bucket), diff: point.diff ?? null }
        : model.summary;

    return (
        <div className="metric-page">
            <PageHeader title={title} back={{ to: "/insights", label: "Insights" }} />
            <div className="metric-body">
                {picker}

                <Card as="section" className="metric-panel metric-main" aria-label={`${title} chart`}>
                    <div aria-live="polite">
                        <ChartReadout rest={model.summary} hovered={point ? head : null}
                            side={head.diff ? { ...head.diff, tone: head.diff.tone === "neutral" ? undefined : head.diff.tone } : undefined} />
                    </div>

                    {model.error ? <p className="metric-empty">{model.error}</p>
                        : model.loading ? <div className="metric-chart-skeleton skeleton" aria-label="Loading" />
                        : model.empty ? <p className="metric-empty">{model.empty}</p>
                        : (
                            <TimeChart points={model.points} span={bucketMs(model.bucket)} series={model.series} target={model.target}
                                invert={model.invert} fromZero={model.fromZero} hideValues={model.hideValues} selected={selected} onSelect={select}
                                label={`${title}, ${BUCKET_LABEL[model.bucket].toLowerCase()}. Use the arrow keys to read each point.`} />
                        )}

                    {model.legend.length > 0 && (
                        <Legend items={model.legend.map(l => ({ label: l.label, color: l.color, dashed: l.kind === "target", hint: l.note }))} />
                    )}

                    {/* One tray: the range, and (when there's a choice) the averaging behind a divider. */}
                    <div className="metric-range-tray">
                        <Segmented label="Range" options={RANGES.map(r => ({ value: r, label: r }))} value={range} onChange={onRange} fill />
                        {buckets.length > 1 && <BucketMenu buckets={buckets} value={model.bucket} onChange={onBucket} />}
                    </div>
                    {controls && <div className="metric-extra">{controls}</div>}
                </Card>

                {children}

                {(model.facts.length > 0 || model.factGroups?.length) && (
                    <Card as="section" className="metric-panel" aria-label="Insights">
                        <CardHeader title="Insights" />
                        {model.factGroups?.length ? <StatGrid groups={model.factGroups} /> : <StatGrid stats={model.facts.map(f => ({ label: f.label, value: f.value }))} />}
                    </Card>
                )}

                {model.rows.length > 0 && (
                    <Card as="section" className="metric-panel" aria-label="Data">
                        <CardHeader title="Data" />
                        <DataTable label={`${title} data`} columns={DATA_COLUMNS} data={model.rows} getRowId={r => r.key}
                            density="compact" pageSize={DATA_ROWS}
                            onRowClick={model.rows.some(r => r.onOpen) ? (r => r.onOpen?.()) : undefined} />
                    </Card>
                )}

            </div>
        </div>
    );
}

/** Averaging: the kit's single-choice filter menu (a popover wider, a bottom sheet on a phone). */
function BucketMenu({ buckets, value, onChange }: { buckets: Bucket[]; value: Bucket; onChange: (b: Bucket) => void }) {
    return (
        <FilterMenu single look="tray" label="Averaging" icon={null} options={buckets.map(b => ({ value: b, label: BUCKET_LABEL[b] }))}
            selected={[value]} onChange={v => v[0] && onChange(v[0])} />
    );
}

export default MetricPage;
