import type { LoggedWorkout } from "../logbook/api.ts";
import type { Session, Sport } from "./api.ts";

/** Imported activities are named by their sport ("Morning Run", "Road Cycling", "Pool Swim"). */
export function sportOfName(name: string): Sport | null {
    if (/\b(run|running|jog|jogging)\b/i.test(name)) return "Run";
    if (/\b(ride|riding|cycling|bike|biking)\b/i.test(name)) return "Ride";
    if (/\b(swim|swimming)\b/i.test(name)) return "Swim";
    return null;
}

const day = (iso: string) => {
    const d = new Date(iso);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/** An imported activity (Strava, Google Health) of the same sport on the session's day marks it done; no lap matching. */
export const isDone = (session: Pick<Session, "sport" | "date">, logs: LoggedWorkout[]): boolean =>
    !!session.date && logs.some(l => !!l.source && day(l.loggedAt) === session.date && sportOfName(l.name) === session.sport);

const KM: Record<string, number> = { Km: 1, km: 1, Miles: 1.609344, miles: 1.609344, Meters: 0.001, meters: 0.001 };
const seconds = (duration: string | null) => {
    const [h, m, s] = (duration ?? "").split(":").map(Number);
    return (h || 0) * 3600 + (m || 0) * 60 + (s || 0);
};

/** Seconds per km: the median over your last nine runs or rides with a distance and a time; null for a swim or no history. */
export function recentPace(sport: Sport, logs: LoggedWorkout[]): number | null {
    if (sport === "Swim") return null;
    const paces = [...logs].sort((a, b) => b.loggedAt.localeCompare(a.loggedAt))
        .filter(l => sportOfName(l.name) === sport)
        .flatMap(l => l.exercises.flatMap(e => e.sets))
        .flatMap(s => {
            const km = (s.distance ?? 0) * (KM[s.distanceUnit ?? "Km"] ?? 1);
            const sec = seconds(s.duration);
            return km > 0 && sec > 0 ? [sec / km] : [];
        })
        .slice(0, 9).sort((a, b) => a - b);
    return paces.length ? Math.round(paces[Math.floor(paces.length / 2)]) : null;
}
