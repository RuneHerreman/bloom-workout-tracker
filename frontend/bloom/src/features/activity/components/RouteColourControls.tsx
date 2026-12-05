import type { ColourScale, MetricInfo, RouteMetric, ValueRange } from "../routeColour.ts";
import { ROUTE_METRICS } from "../routeColour.ts";

interface PickerProps {
    infos: Record<RouteMetric, MetricInfo>;
    available: ReadonlySet<RouteMetric>;
    value: RouteMetric | null;
    onChange: (m: RouteMetric | null) => void;
}

/** Choose what colours the route. Options the activity has no data for are disabled (and say why). */
export function RouteMetricPicker({ infos, available, value, onChange }: PickerProps) {
    return (
        <div className="activity-toggle route-metric-picker" role="group" aria-label="Colour the route by">
            <button type="button" aria-pressed={value == null} onClick={() => onChange(null)}>Plain</button>
            {ROUTE_METRICS.map(key => {
                const has = available.has(key);
                const label = infos[key].label;
                return (
                    <button
                        key={key}
                        type="button"
                        aria-pressed={value === key}
                        disabled={!has}
                        title={has ? undefined : `This activity has no ${label.toLowerCase()} data`}
                        onClick={() => onChange(key)}
                    >
                        {label}
                    </button>
                );
            })}
        </div>
    );
}

interface LegendProps {
    info: MetricInfo;
    range: ValueRange;
    scale: ColourScale;
}

/** Colour key with the range it spans, so colour is never the only signal. */
export function RouteLegend({ info, range, scale }: LegendProps) {
    const { legend } = scale;
    return (
        <div className="route-legend" data-testid="route-legend">
            <span className="route-legend-title">{info.label}{info.unit ? ` (${info.unit})` : ""}</span>
            {legend.kind === "ramp" ? (
                <>
                    <span className="route-legend-end">{info.format(range.min)}</span>
                    <span className="route-legend-bar" aria-hidden style={{ background: `linear-gradient(to right, ${legend.stops.join(", ")})` }} />
                    <span className="route-legend-end">{info.format(range.max)}</span>
                </>
            ) : (
                <ul className="route-legend-bands">
                    {legend.bands.map(b => (
                        <li key={b.label}><span className="route-legend-swatch" aria-hidden style={{ background: b.colour }} />{b.label}</li>
                    ))}
                </ul>
            )}
        </div>
    );
}
