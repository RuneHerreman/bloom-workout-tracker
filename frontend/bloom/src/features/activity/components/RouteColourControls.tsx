import Segmented from "../../../components/general/Segmented.tsx";
import type { ColourScale, MetricInfo, RouteMetric, ValueRange } from "../routeColour.ts";
import { ROUTE_METRICS } from "../routeColour.ts";
import {t} from "../../../i18n/index.ts";

interface PickerProps {
    infos: Record<RouteMetric, MetricInfo>;
    available: ReadonlySet<RouteMetric>;
    value: RouteMetric | null;
    onChange: (m: RouteMetric | null) => void;
}

/** Choose what colours the route: the kit's segmented control, offering only what the activity has data for. */
export function RouteMetricPicker({ infos, available, value, onChange }: PickerProps) {
    const options = [{ value: "plain", label: t("Plain") }, ...ROUTE_METRICS.filter(k => available.has(k)).map(k => ({ value: k as string, label: infos[k].label }))];
    return (
        <Segmented label={t("Colour the route by")} size="sm" className="route-metric-picker" options={options}
            value={value ?? "plain"} onChange={v => onChange(v === "plain" ? null : v as RouteMetric)} />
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
