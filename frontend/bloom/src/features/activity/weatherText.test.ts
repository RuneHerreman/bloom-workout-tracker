import { describe, expect, it } from "vitest";
import { compass, weatherParts } from "./weatherText.ts";

const weather = { temperatureC: 18.4, apparentTemperatureC: 16.2, humidityPct: 70, windSpeedMps: 4, windFromDeg: 225, precipitationMm: 0 };

describe("weather copy", () => {
    it("names the wind's direction", () => expect([0, 44, 225, 350].map(compass)).toEqual(["N", "NE", "SW", "N"]));
    it("shows temperature, humidity and wind in km/h", () =>
        expect(weatherParts(weather)).toEqual(["18 °C, feels like 16 °C", "Humidity 70%", "Wind 14 km/h SW"]));
    it("mentions rain only when it rained, and feels-like only when it differs", () =>
        expect(weatherParts({ ...weather, apparentTemperatureC: 18, windSpeedMps: 0, precipitationMm: 1.25 }))
            .toEqual(["18 °C", "Humidity 70%", "No wind", "Rain or snow 1.3 mm"]));
});
