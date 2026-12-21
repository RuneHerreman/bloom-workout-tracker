import { parseDuration } from "../templates/templateUtils.ts";

/** Pace or speed of one cardio row: min/km for running and the like, km/h for anything on a bike. Null until both numbers are in. */
export function cardioPace(duration: string | null | undefined, km: number | null | undefined, exerciseName: string): string | null {
    if (!duration || !km || km <= 0) return null;
    const [h, m, s] = parseDuration(duration);
    const seconds = h * 3600 + m * 60 + s;
    if (seconds <= 0) return null;
    if (/cycl|bike|ride|biking/i.test(exerciseName)) return `${(km / (seconds / 3600)).toFixed(1)} km/h`;
    const perKm = Math.round(seconds / km);
    return `${Math.floor(perKm / 60)}:${String(perKm % 60).padStart(2, "0")} /km`;
}
