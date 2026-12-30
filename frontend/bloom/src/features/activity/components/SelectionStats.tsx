import StatGrid from "../../../components/ui/StatGrid.tsx";
import { useMemo } from "react";
import { formatClock, formatKm, formatPaceMinKm, hasDistance, isSpeedSport, paceMinKm, speedKmh, type Streams } from "../activityData.ts";
import { rangeStats, type Range } from "../rangeStats.ts";
import {t} from "../../../i18n/index.ts";

interface Tile { label: string; value: string; unit?: string }

/** Numbers for the selected stretch (#50). Tiles without data are left out, like in the summary. */
function SelectionStats({ streams, range, onClear }: { streams: Streams; range: Range; onClear: () => void }) {
    const stats = useMemo(() => rangeStats(streams, range), [streams, range]);
    const from = streams.distanceM[range.start] / 1000, to = streams.distanceM[range.end] / 1000;

    const far = hasDistance(streams), clock = streams.timeS;
    const stretch = far ? `${from.toFixed(2)} – ${to.toFixed(2)} km` : clock && `${formatClock(clock[range.start])} – ${formatClock(clock[range.end])}`;
    const tiles: Tile[] = far ? [{ label: t("Distance"), value: formatKm(stats.distanceM), unit: "km" }] : [];
    if (stats.seconds != null) tiles.push({ label: t("Time"), value: formatClock(stats.seconds) });
    if (far && stats.avgSpeedMps != null) {
        tiles.push(isSpeedSport(streams.sport)
            ? { label: t("Avg speed"), value: speedKmh(stats.avgSpeedMps).toFixed(1), unit: "km/h" }
            : { label: t("Avg pace"), value: formatPaceMinKm(paceMinKm(stats.avgSpeedMps)), unit: "/km" });
    }
    if (stats.avgHr != null) tiles.push({ label: t("Avg HR"), value: String(Math.round(stats.avgHr)), unit: "bpm" });
    if (stats.gainM != null) tiles.push({ label: t("Elev gain"), value: `+${Math.round(stats.gainM)}`, unit: "m" });
    if (stats.lossM != null) tiles.push({ label: t("Elev loss"), value: `−${Math.round(stats.lossM)}`, unit: "m" });

    return (
        <div className="activity-selection-card" role="region" aria-label={t("Selected stretch")} data-testid="selection-stats">
            <div className="activity-selection-head">
                <h3 className="ui-stat-group-label activity-selection-title">
                    {t("Selection")}{" "}<span>{stretch}</span>
                </h3>
                <button type="button" className="activity-selection-clear" onClick={onClear}><span className="ui-label">{t("Clear")}</span></button>
            </div>
            <div className="activity-selection-stats"><StatGrid stats={tiles} /></div>
        </div>
    );
}

export default SelectionStats;
