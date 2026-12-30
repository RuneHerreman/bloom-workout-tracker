import Segmented from "../../../components/general/Segmented.tsx";
import { useMemo, useState } from "react";
import {
    averageSpeedMps, formatClock, formatPaceMinKm, hasDistance, hasGps, hasValues, isSpeedSport, paceMinKm, speedKmh, speedSeries,
    type Streams,
} from "../activityData.ts";
import { zoneColourVar } from "../../zones/zones.ts";
import type { Range } from "../rangeStats.ts";
import StackedChart, { type ChartBand, type ChartSpec } from "./StackedChart.tsx";
import { locale } from "../../../i18n/index.ts";
import {t} from "../../../i18n/index.ts";

export type XAxisMode = "distance" | "time";

interface Props {
    streams: Streams;
    cursor: number | null;
    onCursor: (index: number | null) => void;
    selection: Range | null;
    onSelect: (range: Range) => void;
}

function niceTicks(lo: number, hi: number, steps: number[], target = 5): number[] {
    const span = hi - lo;
    const step = steps.find(s => span / s <= target) ?? steps[steps.length - 1];
    const out: number[] = [];
    for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(v);
    return out;
}

const KM_STEPS = [0.25, 0.5, 1, 2, 5, 10, 20, 25, 50, 100];
const SEC_STEPS = [30, 60, 120, 300, 600, 900, 1800, 3600, 7200, 14400];

/** The five zones colour the heart-rate line: each runs from the previous bound to its own. */
const zoneBands = (bounds: number[]): ChartBand[] =>
    Array.from({ length: bounds.length + 1 }, (_, z) => ({ from: z === 0 ? null : bounds[z - 1], to: z === bounds.length ? null : bounds[z], color: zoneColourVar(z) }));

/**
 * The stacked, synced charts: pace/speed, heart rate, elevation, cadence, power on one shared x axis
 * (distance or time). A chart whose stream has no readings is not drawn at all.
 * Dragging across any chart selects a stretch (#50), shaded on all of them.
 */
function ActivityCharts({ streams, cursor, onCursor, selection, onSelect }: Props) {
    const [mode, setMode] = useState<XAxisMode>("distance");
    const canTime = !!streams.timeS;
    const far = hasDistance(streams);
    const axis: XAxisMode = !canTime ? "distance" : far ? mode : "time";

    const xs = useMemo(
        () => (axis === "time" ? streams.timeS! : streams.distanceM.map(d => d / 1000)),
        [axis, streams],
    );
    const xDomain = useMemo<[number, number]>(() => [xs[0], xs[xs.length - 1]], [xs]);
    const xTicks = useMemo(
        () => (axis === "time" ? niceTicks(xDomain[0], xDomain[1], SEC_STEPS) : niceTicks(xDomain[0], xDomain[1], KM_STEPS)),
        [axis, xDomain],
    );
    const formatX = axis === "time" ? formatClock : (v: number) => `${+v.toFixed(2)}`;
    const xLabel = axis === "time" ? t("time") : t("distance");

    const specs = useMemo<ChartSpec[]>(() => {
        const out: ChartSpec[] = [];
        const speed = speedSeries(streams);
        if (hasValues(speed)) {
            const ride = isSpeedSport(streams.sport);
            const values = speed.map(v => (v == null ? null : ride ? speedKmh(v) : paceMinKm(v)));
            const avg = averageSpeedMps(streams);
            out.push(ride
                ? { key: "pace", title: t("Speed"), unit: "km/h", color: "var(--act-pace)", values, format: v => v.toFixed(1), trim: true,
                    summary: avg ? t("avg {value} km/h", { value: speedKmh(avg).toFixed(1) }) : undefined }
                : { key: "pace", title: t("Pace"), unit: "/km", color: "var(--act-pace)", values, format: formatPaceMinKm, trim: true, invert: true,
                    also: p => `${speedKmh(1000 / p / 60).toFixed(1)} km/h`,
                    summary: avg ? t("avg {value} /km", { value: formatPaceMinKm(paceMinKm(avg)) }) : undefined });
        }
        if (hasValues(streams.hr)) {
            out.push({ key: "hr", title: t("Heart rate"), unit: "bpm", color: "var(--act-hr)", values: streams.hr, format: v => String(Math.round(v)),
                summary: streams.stats.avgHr ? t("avg {value} bpm", { value: Math.round(streams.stats.avgHr) }) : undefined,
                bands: streams.zones ? zoneBands(streams.zones.upperBounds) : undefined });
        }
        if (hasValues(streams.eleM)) {
            out.push({ key: "elevation", title: t("Elevation"), unit: "m", color: "var(--act-ele)", values: streams.eleM, area: true, format: v => String(Math.round(v)),
                summary: streams.stats.elevationGainM ? `+${Math.round(streams.stats.elevationGainM)} m` : undefined });
        }
        if (hasValues(streams.cadence)) {
            out.push({ key: "cadence", title: t("Cadence"), unit: "rpm", color: "var(--act-cadence)", values: streams.cadence, format: v => String(Math.round(v)),
                summary: streams.stats.avgCadence ? t("avg {value} rpm", { value: Math.round(streams.stats.avgCadence) }) : undefined });
        }
        if (hasValues(streams.powerW)) {
            out.push({ key: "power", title: t("Power"), unit: "W", color: "var(--act-power)", values: streams.powerW, format: v => String(Math.round(v)),
                summary: streams.stats.avgPowerW ? t("avg {value} W", { value: Math.round(streams.stats.avgPowerW) }) : undefined });
        }
        return out;
    }, [streams]);

    if (specs.length === 0) return null;
    const backdrop = hasValues(streams.eleM) ? streams.eleM : null;
    // The clock time of the cursor, from the start and the seconds into the activity: when it happened, not only how far in.
    const clockAt = (i: number) => streams.timeS?.[i] != null
        ? new Date(new Date(streams.startedAt).getTime() + streams.timeS[i]! * 1000).toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" })
        : null;
    const at = cursor != null ? clockAt(cursor) : null;

    return (
        <div className="ui-card activity-charts">
            {/* Without a distance there is nothing to switch, and the graph itself says when. */}
            {far && <div className="activity-charts-bar">
                <p className="activity-cursor-readout" aria-live="off" title={hasGps(streams) ? t("Hover or tap a chart to follow along on the map. Drag across it to select a stretch.") : t("Drag across a chart to select a stretch.")}>
                    {cursor != null
                        ? <>{at && <b>{at} · </b>}{axis === "time" ? formatClock(xs[cursor]) : `${xs[cursor].toFixed(2)} km`}
                            {axis === "time" ? t(" · {value} km", { value: (streams.distanceM[cursor] / 1000).toFixed(2) }) : streams.timeS ? ` · ${formatClock(streams.timeS[cursor])}` : ""}</>
                        : "\u00a0"}
                </p>
                {canTime && (
                    <Segmented size="sm" label={t("Chart x axis")} value={axis} onChange={setMode}
                        options={[{ value: "distance", label: t("Distance") }, { value: "time", label: t("Time") }]} />
                )}
            </div>}
            {specs.map((spec, i) => (
                <StackedChart
                    key={spec.key}
                    spec={spec}
                    xs={xs}
                    xDomain={xDomain}
                    xTicks={xTicks}
                    formatX={formatX}
                    at={at}
                    xLabel={xLabel}
                    cursor={cursor}
                    onCursor={onCursor}
                    backdrop={spec.key === "elevation" ? null : backdrop}
                    showXAxis={i === specs.length - 1}
                    selection={selection}
                    onSelect={onSelect}
                />
            ))}
        </div>
    );
}

export default ActivityCharts;
