// What an open log fetches besides the list: its GPS tracks, the recorded heart rate, the route's numbers and the insight
// line. Kept here so the log and its preload use the same keys, and a log is ready by the time it opens.

import { getRouteStreams } from "../activity/api.ts";
import { getWorkoutInsight } from "../insights/api.ts";
import { getRoutePolylines } from "../routes/api.ts";
import { preload } from "../insights/metric/useLoad.ts";
import { getLog, getWorkoutHeartRate, type LoggedWorkout } from "./api.ts";

const tracksOf = (log: LoggedWorkout) => log.exercises.filter(e => e.gpxData || e.hasRoute);

export const trackLoad = (log: LoggedWorkout) =>
    log.exercises.some(e => e.hasRoute && !e.gpxData) ? { key: `log-tracks:${log.id}`, load: () => getLog(log.id) } : null;

/** The simplified line of every route (small, one request for all), so a log's map draws before its full track is in. */
export const routeLinesLoad = { key: "route-lines", load: () => getRoutePolylines(null, new Date().toLocaleDateString("sv-SE")) };

export const heartRateLoad = (log: LoggedWorkout) =>
    log.recording ? { key: `log-hr:${log.id}`, load: () => getWorkoutHeartRate(log.id) } : null;

/** Only with a single track: its numbers lead the summary, like a Strava activity. */
export const routeLoad = (log: LoggedWorkout) => {
    const tracks = tracksOf(log);
    return tracks.length === 1 ? { key: `log-route:${log.id}`, load: () => getRouteStreams(log.id, tracks[0].order) } : null;
};

export const insightLoad = (workoutId: string) => ({ key: `workout-insight:${workoutId}`, load: () => getWorkoutInsight(workoutId) });

/** Fetches what a saved log needs before it is opened; what's there or on its way isn't asked for again. */
export async function preloadLog(log: LoggedWorkout, insights: boolean): Promise<void> {
    await Promise.all([
        preload(trackLoad(log)), preload(heartRateLoad(log)), preload(routeLoad(log)), insights ? preload(insightLoad(log.id)) : null,
    ]);
}

/** The person asked their browser to use less data: only fetch what they open. */
export const savesData = () => !!(navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
