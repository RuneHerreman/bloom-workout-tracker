import { useMemo } from "react";
import { formatClock, formatKm, formatPaceMinKm, isSpeedSport, paceMinKm, speedKmh, type Streams } from "../activityData.ts";
import { rangeStats, type Range } from "../rangeStats.ts";

interface Tile { label: string; value: string; unit?: string }

/** Numbers for the selected stretch (#50). Tiles without data are left out, like in the summary. */
function SelectionStats({ streams, range, onClear }: { streams: Streams; range: Range; onClear: () => void }) {
    const stats = useMemo(() => rangeStats(streams, range), [streams, range]);
    const from = streams.distanceM[range.start] / 1000, to = streams.distanceM[range.end] / 1000;

    const tiles: Tile[] = [{ label: "Distance", value: formatKm(stats.distanceM), unit: "km" }];
    if (stats.seconds != null) tiles.push({ label: "Time", value: formatClock(stats.seconds) });
    if (stats.avgSpeedMps != null) {
        tiles.push(isSpeedSport(streams.sport)
            ? { label: "Avg speed", value: speedKmh(stats.avgSpeedMps).toFixed(1), unit: "km/h" }
            : { label: "Avg pace", value: formatPaceMinKm(paceMinKm(stats.avgSpeedMps)), unit: "/km" });
    }
    if (stats.avgHr != null) tiles.push({ label: "Avg HR", value: String(Math.round(stats.avgHr)), unit: "bpm" });
    if (stats.gainM != null) tiles.push({ label: "Elev gain", value: `+${Math.round(stats.gainM)}`, unit: "m" });
    if (stats.lossM != null) tiles.push({ label: "Elev loss", value: `−${Math.round(stats.lossM)}`, unit: "m" });

    return (
        <div className="activity-selection-card" role="region" aria-label="Selected stretch" data-testid="selection-stats">
            <div className="activity-selection-head">
                <h3 className="activity-selection-title">
                    Selection <span>{from.toFixed(2)} – {to.toFixed(2)} km</span>
                </h3>
                <button type="button" className="activity-selection-clear" onClick={onClear}>Clear</button>
            </div>
            <dl className="activity-summary activity-selection-stats">
                {tiles.map(t => (
                    <div key={t.label} className="activity-stat">
                        <dt>{t.label}</dt>
                        <dd>{t.value}{t.unit && <span className="activity-stat-unit"> {t.unit}</span>}</dd>
                    </div>
                ))}
            </dl>
        </div>
    );
}

export default SelectionStats;
