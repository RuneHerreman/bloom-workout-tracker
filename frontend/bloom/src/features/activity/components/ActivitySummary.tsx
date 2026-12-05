import { formatClock, formatKm, formatPaceMinKm, isSpeedSport, paceMinKm, speedKmh, type Streams } from "../activityData.ts";

interface Tile { label: string; value: string; unit?: string }

/** The headline numbers; a tile without data is left out. */
function ActivitySummary({ streams }: { streams: Streams }) {
    const s = streams.stats;
    const moving = s.movingSeconds ?? s.elapsedSeconds;
    const tiles: Tile[] = [{ label: "Distance", value: formatKm(s.distanceM), unit: "km" }];
    if (s.elapsedSeconds != null) tiles.push({ label: "Time", value: formatClock(s.movingSeconds ?? s.elapsedSeconds) });
    if (moving && s.distanceM > 0) {
        const mps = s.distanceM / moving;
        tiles.push(isSpeedSport(streams.sport)
            ? { label: "Avg speed", value: speedKmh(mps).toFixed(1), unit: "km/h" }
            : { label: "Avg pace", value: formatPaceMinKm(paceMinKm(mps)), unit: "/km" });
    }
    if (s.elevationGainM != null) tiles.push({ label: "Elevation", value: `+${Math.round(s.elevationGainM)}`, unit: "m" });
    if (s.avgHr != null) tiles.push({ label: "Avg HR", value: String(Math.round(s.avgHr)), unit: "bpm" });
    if (s.avgPowerW != null) tiles.push({ label: "Avg power", value: String(Math.round(s.avgPowerW)), unit: "W" });
    if (s.avgCadence != null) tiles.push({ label: "Avg cadence", value: String(Math.round(s.avgCadence)), unit: "rpm" });

    return (
        <dl className="activity-summary">
            {tiles.map(t => (
                <div key={t.label} className="activity-stat">
                    <dt>{t.label}</dt>
                    <dd>{t.value}{t.unit && <span className="activity-stat-unit"> {t.unit}</span>}</dd>
                </div>
            ))}
        </dl>
    );
}

export default ActivitySummary;
