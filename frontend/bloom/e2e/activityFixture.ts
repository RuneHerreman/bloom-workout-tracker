/** A synthetic run for the activity page: the API is mocked, so the suite doesn't depend on seeded routes. */
export const ACTIVITY_ID = "11111111-2222-4333-8444-555555555555";

export function streamsFixture(opts: { hr?: boolean; zones?: boolean } = {}) {
    const hr = opts.hr ?? true;
    const count = 240;
    const distanceM: number[] = [], timeS: number[] = [], lat: number[] = [], lon: number[] = [];
    const eleM: number[] = [], heart: number[] = [], cadence: number[] = [], speedMps: number[] = [];
    for (let i = 0; i < count; i++) {
        const f = i / (count - 1);
        distanceM.push(f * 5200);
        timeS.push(f * 1650);
        const a = f * Math.PI * 2;
        lat.push(51.05 + Math.sin(a) * 0.01);
        lon.push(3.72 + Math.cos(a) * 0.016 - 0.016);
        eleM.push(10 + 12 * Math.sin(f * 6) + f * 8);
        heart.push(Math.round(125 + 40 * f + 6 * Math.sin(f * 30)));
        cadence.push(Math.round(168 + 6 * Math.sin(f * 20)));
        speedMps.push(3.1 + 0.4 * Math.sin(f * 9));
    }
    return {
        workoutId: ACTIVITY_ID,
        sport: "run",
        startedAt: "2026-11-21T08:30:00Z",
        stats: {
            distanceM: 5200, elapsedSeconds: 1650, movingSeconds: 1620, elevationGainM: 41, elevationLossM: 30,
            avgHr: hr ? 148 : null, maxHr: hr ? 168 : null, avgCadence: 169, avgPowerW: null,
        },
        count, distanceM, timeS, lat, lon, eleM,
        hr: hr ? heart : null,
        cadence,
        powerW: null,
        speedMps,
        polyline: "",
        weather: { temperatureC: 18.4, apparentTemperatureC: 16.2, humidityPct: 70, windSpeedMps: 4, windFromDeg: 225, precipitationMm: 1.2 },
        // The user's zones (max HR 190, % of max) and the 1620 s of moving time spread over them.
        zones: opts.zones && hr ? { method: "MaxHr", maxHr: 190, restingHr: null, lthr: null, upperBounds: [114, 133, 152, 171] } : null,
        zoneSeconds: opts.zones && hr ? [180, 520, 480, 300, 140] : null,
    };
}

const effort = (key: string, label: string, distanceM: number, durationS: number, startIndex: number, endIndex: number, isPr: boolean) => ({
    key, label, kind: "Distance", distanceM, durationS,
    startDistanceM: Math.round((startIndex / 239) * 5200 * 10) / 10, startTimeS: Math.round((startIndex / 239) * 1650 * 10) / 10,
    startIndex, endIndex, avgSpeedMps: distanceM / durationS, avgPowerW: null, isPr, isRecord: isPr,
});

/** The best efforts of the synthetic run (5.2 km in 27:30): a 1 km that is no PR and a 5 km that is. */
export function bestEffortsFixture() {
    return {
        workoutId: ACTIVITY_ID,
        efforts: [
            effort("400m", "400 m", 400, 118, 30, 48, false),
            effort("1k", "1 km", 1000, 301, 100, 147, false),
            effort("5k", "5 km", 5000, 1585, 0, 232, true),
        ],
    };
}

/** The user's records for the Insights panel: a run PR set recently, and a ride record from a while ago. */
export function recordsFixture() {
    const at = (iso: string, e: ReturnType<typeof effort>) => ({ workoutId: ACTIVITY_ID, startedAt: iso, sport: "Outdoor Run", effort: e });
    const fiveOld = at("2025-03-01T08:00:00Z", effort("5k", "5 km", 5000, 1700, 0, 232, false));
    const five = at(new Date(Date.now() - 2 * 86_400_000).toISOString(), effort("5k", "5 km", 5000, 1585, 0, 232, true));
    const k1 = at("2025-03-01T08:00:00Z", effort("1k", "1 km", 1000, 301, 100, 147, false));
    return {
        records: [
            { key: "1k", label: "1 km", kind: "Distance", sport: "Running", activities: 4, best: k1, progression: [k1] },
            { key: "5k", label: "5 km", kind: "Distance", sport: "Running", activities: 3, best: five, progression: [fiveOld, five] },
            {
                key: "power-20m", label: "20 min power", kind: "Power", sport: "Cycling", activities: 2,
                best: { workoutId: ACTIVITY_ID, startedAt: "2025-06-01T08:00:00Z", sport: "Road Cycling", effort: { ...effort("power-20m", "20 min power", 9600, 1200, 10, 200, false), kind: "Power", avgPowerW: 262, avgSpeedMps: 8 } },
                progression: [],
            },
        ],
    };
}
