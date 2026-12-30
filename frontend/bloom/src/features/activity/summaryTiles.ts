import {
    averageSpeedMps, formatClock, formatKm, formatPaceMinKm, hasDistance, isSpeedSport, maxSpeedMps, MAX_SPEED_WINDOW_S, paceMinKm, speedKmh, type Streams,
} from "./activityData.ts";
import {t} from "../../i18n/index.ts";

export interface Tile { label: string; value: string; unit?: string }

/** The headline numbers of a route; a tile without data is left out. Also the cardio tiles of a log with a route. */
export function summaryTiles(streams: Streams): Tile[] {
    const s = streams.stats;
    const tiles: Tile[] = hasDistance(streams) ? [{ label: t("Distance"), value: formatKm(s.distanceM), unit: "km" }] : [];
    if (s.elapsedSeconds != null) tiles.push({ label: t("Time"), value: formatClock(s.movingSeconds ?? s.elapsedSeconds) });
    const mps = averageSpeedMps(streams);
    if (mps != null) {
        tiles.push(isSpeedSport(streams.sport)
            ? { label: t("Avg speed"), value: speedKmh(mps).toFixed(1), unit: "km/h" }
            : { label: t("Avg pace"), value: formatPaceMinKm(paceMinKm(mps)), unit: "/km" });
    }
    if (s.elevationGainM != null) tiles.push({ label: t("Elevation"), value: `+${Math.round(s.elevationGainM)}`, unit: "m" });
    if (s.avgHr != null) tiles.push({ label: t("Avg HR"), value: String(Math.round(s.avgHr)), unit: "bpm" });
    if (s.avgPowerW != null) tiles.push({ label: t("Avg power"), value: String(Math.round(s.avgPowerW)), unit: "W" });
    if (s.avgCadence != null) tiles.push({ label: t("Avg cadence"), value: String(Math.round(s.avgCadence)), unit: "rpm" });
    return tiles;
}

/** The analysis page's tiles: the headline numbers with the top speed after the average. */
export function analysisTiles(streams: Streams): Tile[] {
    const tiles = summaryTiles(streams);
    const max = maxSpeedMps(streams);
    if (max == null) return tiles;
    const at = tiles.findIndex(entry => entry.label === "Avg pace" || entry.label === "Avg speed") + 1 || tiles.length;
    const tile = { label: t("Max speed ({MAX_SPEED_WINDOW_S} s)", { MAX_SPEED_WINDOW_S }), value: speedKmh(max).toFixed(1), unit: "km/h" };
    return [...tiles.slice(0, at), tile, ...tiles.slice(at)];
}
