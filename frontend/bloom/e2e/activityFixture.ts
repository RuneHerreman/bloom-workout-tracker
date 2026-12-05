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
        // The user's zones (max HR 190, % of max) and the 1620 s of moving time spread over them.
        zones: opts.zones && hr ? { method: "MaxHr", maxHr: 190, restingHr: null, lthr: null, upperBounds: [114, 133, 152, 171] } : null,
        zoneSeconds: opts.zones && hr ? [180, 520, 480, 300, 140] : null,
    };
}
