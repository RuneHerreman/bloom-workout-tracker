import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { Check, ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import TimeChart from "../../../components/charts/TimeChart.tsx";
import Segmented from "../../../components/general/Segmented.tsx";
import Overlay from "../../../components/general/OverlayComponent.tsx";
import { BUCKET_LABEL, bucketLabel, bucketMs, RANGES, type Bucket, type RangeKey } from "../range.ts";
import type { MetricModel } from "./model.ts";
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

/**
 * One metric, MacroFactor-style: the range's average and change on top (a point's value while you scrub), the chart,
 * range and averaging, then what the marks mean, a few facts and the numbers themselves.
 */
function MetricPage({ title, model, range, onRange, buckets, onBucket, picker, controls, children }: MetricPageProps) {
    const [selected, setSelected] = useState<number | null>(null);
    const [allRows, setAllRows] = useState(false);
    const select = useCallback((i: number | null) => setSelected(i), []);

    const point = selected != null && model.starts[selected] ? model.pointHeadline(selected) : null;
    const head = point
        ? { ...point, label: point.label ?? bucketLabel(model.starts[selected!], model.bucket), diff: point.diff ?? null }
        : model.summary;
    const rows = allRows ? model.rows : model.rows.slice(0, DATA_ROWS);

    return (
        <div className="metric-page">
            <header className="metric-top">
                <Link to="/insights" className="metric-back"><ChevronLeft size={18} aria-hidden />Insights</Link>
                <h1 className="metric-title">{title}</h1>
            </header>

            {picker}

            <section className="metric-panel metric-main" aria-label={`${title} chart`}>
                <div className="metric-headline" aria-live="polite">
                    <div className="metric-headline-main">
                        <span className="metric-headline-label">{head.label}</span>
                        <span className="metric-headline-value">
                            {head.value}{head.unit && <span className="metric-headline-unit"> {head.unit}</span>}
                        </span>
                    </div>
                    {head.diff && (
                        <div className="metric-headline-side">
                            <span className="metric-headline-label">{head.diff.label}</span>
                            <span className={`metric-headline-diff tone-${head.diff.tone}`}>{head.diff.value}</span>
                        </div>
                    )}
                </div>

                {model.error ? <p className="metric-empty">{model.error}</p>
                    : model.loading ? <div className="metric-chart-skeleton skeleton" aria-label="Loading" />
                    : model.empty ? <p className="metric-empty">{model.empty}</p>
                    : (
                        <TimeChart points={model.points} span={bucketMs(model.bucket)} series={model.series} target={model.target}
                            invert={model.invert} fromZero={model.fromZero} hideValues={model.hideValues} selected={selected} onSelect={select}
                            label={`${title}, ${BUCKET_LABEL[model.bucket].toLowerCase()}. Use the arrow keys to read each point.`} />
                    )}

                {/* One tray: the range, and (when there's a choice) the averaging behind a divider. */}
                <div className="metric-range-tray">
                    <Segmented label="Range" options={RANGES.map(r => ({ value: r, label: r }))} value={range} onChange={onRange} fill />
                    {buckets.length > 1 && <BucketMenu buckets={buckets} value={model.bucket} onChange={onBucket} />}
                </div>
                {controls && <div className="metric-extra">{controls}</div>}
            </section>

            {model.legend.length > 0 && (
                <section className="metric-panel metric-legend" aria-label="Legend">
                    {model.legend.map(l => (
                        <div key={l.label} className="metric-legend-item">
                            <span className={`metric-key metric-key-${l.kind}`} style={{ ["--key" as string]: l.color }} aria-hidden />
                            <span>
                                <span className="metric-legend-label">{l.label}</span>
                                {l.note && <span className="metric-legend-note">{l.note}</span>}
                            </span>
                        </div>
                    ))}
                </section>
            )}

            {children}

            {model.facts.length > 0 && (
                <section className="metric-panel" aria-labelledby="metric-facts">
                    <h2 id="metric-facts" className="metric-section-title">Insights</h2>
                    <dl className="metric-facts">
                        {model.facts.map(f => (
                            <div key={f.label}><dt>{f.label}</dt><dd>{f.value}</dd></div>
                        ))}
                    </dl>
                </section>
            )}

            {model.rows.length > 0 && (
                <section className="metric-panel" aria-labelledby="metric-data">
                    <h2 id="metric-data" className="metric-section-title">Data</h2>
                    <ul className="metric-rows">
                        {rows.map(r => (
                            <li key={r.key}>
                                {r.onOpen ? (
                                    <button type="button" className="metric-row-btn" onClick={r.onOpen}>
                                        <span className="metric-row-label"><span className="sr-only">{r.openLabel ?? "Open"}: </span>{r.label}{r.sub && <span className="metric-row-sub">{r.sub}</span>}</span>
                                        <span className="metric-row-value">{r.value}<ChevronRight size={14} aria-hidden className="metric-row-chevron" /></span>
                                    </button>
                                ) : (
                                    <>
                                        <span className="metric-row-label">{r.label}{r.sub && <span className="metric-row-sub">{r.sub}</span>}</span>
                                        <span className="metric-row-value">{r.value}</span>
                                    </>
                                )}
                            </li>
                        ))}
                    </ul>
                    {model.rows.length > DATA_ROWS && (
                        <button type="button" className="metric-more" onClick={() => setAllRows(v => !v)}>
                            {allRows ? "Show less" : `Show all ${model.rows.length}`}
                        </button>
                    )}
                </section>
            )}

        </div>
    );
}

const SHORT: Record<Bucket, string> = { Day: "Daily", Week: "Weekly", Month: "Monthly" };
const phone = () => window.matchMedia("(max-width: 768px)").matches;

/** Averaging: a menu under the button on wide screens, a bottom sheet on a phone. */
function BucketMenu({ buckets, value, onChange }: { buckets: Bucket[]; value: Bucket; onChange: (b: Bucket) => void }) {
    const [open, setOpen] = useState<"menu" | "sheet" | null>(null);
    const wrap = useRef<HTMLDivElement>(null);
    const button = useRef<HTMLButtonElement>(null);
    const close = useCallback(() => { setOpen(null); button.current?.focus(); }, []);
    useEffect(() => {
        if (open !== "menu") return;
        wrap.current?.querySelector<HTMLButtonElement>("[aria-checked=true]")?.focus();
        const out = (e: PointerEvent) => { if (!wrap.current?.contains(e.target as Node)) setOpen(null); };
        const key = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
        document.addEventListener("pointerdown", out);
        document.addEventListener("keydown", key);
        return () => { document.removeEventListener("pointerdown", out); document.removeEventListener("keydown", key); };
    }, [open, close]);
    const pick = (b: Bucket) => { onChange(b); close(); };
    const options = (cls: string) => (
        <div className={cls} role="radiogroup" aria-label="Averaging">
            {buckets.map(b => (
                <button key={b} type="button" role="radio" aria-checked={value === b} className={value === b ? "active" : undefined} onClick={() => pick(b)}>
                    <span>{BUCKET_LABEL[b]}</span>{value === b && <Check size={16} aria-hidden />}
                </button>
            ))}
        </div>
    );
    return (
        <div className="metric-bucket" ref={wrap}>
            <button ref={button} type="button" className="metric-bucket-btn" aria-haspopup="true" aria-expanded={open != null}
                onClick={() => setOpen(open ? null : phone() ? "sheet" : "menu")}>
                <span className="sr-only">Averaging: </span>{SHORT[value]}<ChevronDown size={14} aria-hidden />
            </button>
            {open === "menu" && options("metric-bucket-menu")}
            {open === "sheet" && <Overlay title="Averaging" onClose={close}>{options("metric-sheet-options")}</Overlay>}
        </div>
    );
}

export default MetricPage;
