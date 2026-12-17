import type { Weather } from "./activityData.ts";

const COMPASS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
export const compass = (deg: number) => COMPASS[Math.round(deg / 45) % 8];

/** "18 °C, feels like 16 °C", "Wind 14 km/h SW", ... Rain only when there was some. */
export function weatherParts(w: Weather): string[] {
    const temperature = Math.round(w.temperatureC), feels = Math.round(w.apparentTemperatureC);
    const kmh = Math.round(w.windSpeedMps * 3.6);
    return [
        feels === temperature ? `${temperature} °C` : `${temperature} °C, feels like ${feels} °C`,
        `Humidity ${Math.round(w.humidityPct)}%`,
        kmh === 0 ? "No wind" : `Wind ${kmh} km/h ${compass(w.windFromDeg)}`,
        ...(w.precipitationMm >= 0.1 ? [`Rain or snow ${w.precipitationMm.toFixed(1)} mm`] : []),
    ];
}
