import type { Race, RaceCourse, RaceResult } from "../cardio-fuel/api.ts";
import type { LoggedWorkout } from "../logbook/api.ts";
import { isWorkout } from "../logbook/api.ts";
import type { RacePredictionsData } from "../predictions/api.ts";
import { isoDate, mondayOf, shiftDate } from "../food/timeline.ts";
import { parseDuration } from "../../utils/workoutUtils.ts";
import type { GpxTrackPoint } from "../logbook/gpxUtils.ts";
import type { PlanSport, Recent } from "./racePlan.ts";

// ── What someone did ──────────────────────────────────────────────────────────

const KM_PER_MILE = 1.609344;
type Log = Pick<LoggedWorkout, "exercises" | "kind" | "loggedAt">;
const DISCIPLINE: Record<string, PlanSport> = { Run: "Run", Ride: "Ride", Swim: "Swim" };

function kmOf({ distance, distanceUnit }: { distance: number | null; distanceUnit: string | null }): number {
    const unit = distanceUnit ?? "";
    return (distance ?? 0) * (/^mi/i.test(unit) ? KM_PER_MILE : /^m$|^meter/i.test(unit) ? 0.001 : 1);
}

/** A workout's km and seconds per sport. */
export function sportTotals(log: Pick<LoggedWorkout, "exercises">, sports: ReadonlyMap<string, string>): Map<PlanSport, { km: number; seconds: number }> {
    const out = new Map<PlanSport, { km: number; seconds: number }>();
    for (const { exerciseId, sets } of log.exercises) {
        const sport = DISCIPLINE[sports.get(exerciseId) ?? ""];
        if (!sport) continue;
        const total = out.get(sport) ?? { km: 0, seconds: 0 };
        out.set(sport, total);
        for (const set of sets) {
            const [h, m, s] = parseDuration(set.duration);
            total.km += kmOf(set);
            total.seconds += h * 3600 + m * 60 + s;
        }
    }
    return out;
}

/** Km a week over the last four weeks, and the longest of the last 30 days: what a plan starts from. */
export function recentTraining(logs: Log[], sports: ReadonlyMap<string, string>, today: string): Recent {
    const recent: Recent = { Run: { weekKm: 0, longestKm: 0 }, Ride: { weekKm: 0, longestKm: 0 }, Swim: { weekKm: 0, longestKm: 0 } };
    const month = shiftDate(today, -30), weeks = shiftDate(today, -28);
    for (const log of logs.filter(isWorkout)) {
        const on = isoDate(new Date(log.loggedAt));
        if (on > today || on <= month) continue;
        for (const [sport, { km }] of sportTotals(log, sports)) {
            if (on > weeks) recent[sport].weekKm += km / 4;
            recent[sport].longestKm = Math.max(recent[sport].longestKm, km);
        }
    }
    return recent;
}

/** Km of cardio in each of the last eight weeks, this one last. */
export function cardioKmPerWeek(logs: Log[], today: string): number[] {
    const weeks = Array.from({ length: 8 }, () => 0), monday = mondayOf(today);
    for (const log of logs.filter(isWorkout)) {
        const at = 7 + Math.round((Date.parse(mondayOf(isoDate(new Date(log.loggedAt)))) - Date.parse(monday)) / (7 * 864e5));
        if (at < 0 || at > 7) continue;
        for (const e of log.exercises) for (const s of e.sets) if (s.type === "Cardio") weeks[at]! += kmOf(s);
    }
    return weeks;
}

const USUAL_PACE: Record<PlanSport, number> = { Run: 390, Ride: 150, Swim: 1500 };

/** Seconds a kilometre usually takes them in a sport: the middle one of the last 90 days, or an easy pace for who has none. */
export function usualPace(sport: PlanSport, logs: Log[], sports: ReadonlyMap<string, string>, today: string): number {
    const since = shiftDate(today, -90);
    const paces = logs.filter(l => isWorkout(l) && isoDate(new Date(l.loggedAt)) > since)
        .map(l => sportTotals(l, sports).get(sport)).filter(s => !!s && s.km > 0 && s.seconds > 0).map(s => s!.seconds / s!.km).sort((a, b) => a - b);
    return Math.round(paces[Math.floor(paces.length / 2)] ?? USUAL_PACE[sport]);
}

// ── Times ─────────────────────────────────────────────────────────────────────

export const runMinutes = (r: Pick<Race, "minutes" | "swimMinutes" | "bikeMinutes" | "transition1Minutes" | "transition2Minutes">) =>
    r.minutes - (r.swimMinutes ?? 0) - (r.bikeMinutes ?? 0) - (r.transition1Minutes ?? 0) - (r.transition2Minutes ?? 0);

/** "3:59:07", "45:10". */
export function clock(seconds: number): string {
    const s = Math.round(seconds), pad = (n: number) => String(n).padStart(2, "0");
    return s >= 3600 ? `${Math.floor(s / 3600)}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}` : `${Math.floor(s / 60)}:${pad(s % 60)}`;
}

/** "+1:12", "−0:40". */
export const clockDiff = (seconds: number) => `${seconds < 0 ? "−" : "+"}${clock(Math.abs(seconds))}`;

/** How fast, the way the sport says it: per km for a run, per 100 m for a swim, km/h for a ride. */
export function speedText(sport: PlanSport, km: number, seconds: number): { value: string; unit: string } {
    if (sport === "Ride") return { value: (km / (seconds / 3600)).toFixed(1), unit: "km/h" };
    return { value: clock(seconds / km / (sport === "Swim" ? 10 : 1)), unit: sport === "Swim" ? "/100 m" : "/km" };
}

const PREDICTED_KM: Record<string, number> = { "5k": 5, "10k": 10, half: 21.0975, marathon: 42.195 };

/** The predicted time over any distance: from the nearest one that has a prediction, as long as it's near enough to say something. */
export function predictedSeconds(predictions: RacePredictionsData | null | undefined, km: number | null): number | null {
    if (!predictions || !km) return null;
    const near = predictions.races.filter(r => r.seconds != null && PREDICTED_KM[r.key])
        .map(r => ({ seconds: r.seconds!, km: PREDICTED_KM[r.key]! }))
        .sort((a, b) => Math.abs(Math.log(km / a.km)) - Math.abs(Math.log(km / b.km)))[0];
    if (!near || Math.abs(Math.log(km / near.km)) > Math.log(2)) return null;
    return near.seconds * (km / near.km) ** predictions.exponent;
}

// ── Pacing over hills ─────────────────────────────────────────────────────────

/** What running a slope costs against the flat (Minetti 2002). Downhill gives back less than the lab says: nobody runs that freely in a race. */
export function slopeCost(grade: number): number {
    const i = Math.max(-0.3, Math.min(0.3, grade));
    return Math.max(0.88, (155.4 * i ** 5 - 30.4 * i ** 4 - 43.3 * i ** 3 + 46.3 * i ** 2 + 19.5 * i + 3.6) / 3.6);
}

export interface PaceSplit { fromKm: number; toKm: number; seconds: number; /** From the start to the end of this part. */ elapsed: number; climbM: number | null }

/** The time over a distance as parts of the same effort: slower up, a little faster down. On a flat or unknown course every km is the same. */
export function paceSplits(seconds: number, km: number, course: RaceCourse | null | undefined, everyKm = 1): PaceSplit[] {
    const heights = course?.heightsM ?? [];
    const pieces = heights.length > 1 ? heights.length - 1 : Math.max(1, Math.ceil(km * 10));
    const pieceKm = km / pieces;
    const costs = Array.from({ length: pieces }, (_, i) => pieceKm * (heights.length > 1 ? slopeCost((heights[i + 1]! - heights[i]!) / (pieceKm * 1000)) : 1));
    const total = costs.reduce((a, b) => a + b, 0);
    /** The effort spent by `at` km, and the height there. */
    const spent = (at: number) => {
        const whole = Math.min(pieces, Math.floor(at / pieceKm + 1e-9));
        return costs.slice(0, whole).reduce((a, b) => a + b, 0) + (whole < pieces ? costs[whole]! * (at / pieceKm - whole) : 0);
    };
    const height = (at: number) => {
        const x = Math.min(pieces, at / pieceKm), i = Math.min(pieces - 1, Math.floor(x));
        return heights[i]! + (heights[i + 1]! - heights[i]!) * (x - i);
    };
    const out: PaceSplit[] = [];
    for (let from = 0; from < km - 0.05; from += everyKm) {
        const to = km - from - everyKm < 0.05 ? km : from + everyKm;
        out.push({ fromKm: from, toKm: to, seconds: seconds * (spent(to) - spent(from)) / total, elapsed: seconds * spent(to) / total,
            climbM: heights.length > 1 ? Math.round(height(to) - height(from)) : null });
        if (to === km) break;
    }
    return out;
}

type CoursePoint = Pick<GpxTrackPoint, "distanceKm" | "ele">;

/** The track as long as the run: itself, or a lap of it repeated. Null when it's the file of another distance. */
export function courseOver(points: CoursePoint[], km: number): CoursePoint[] | null {
    const lapKm = points[points.length - 1]?.distanceKm ?? 0, laps = lapKm > 0 ? Math.max(1, Math.round(km / lapKm)) : 0;
    // A measured course is a little off; over several laps nearly every length would fit within 10%.
    if (!laps || laps > 10 || Math.abs(laps * lapKm / km - 1) > (laps === 1 ? 0.1 : 0.05)) return null;
    return Array.from({ length: laps }, (_, lap) => points.slice(lap ? 1 : 0).map(p => ({ ele: p.ele, distanceKm: p.distanceKm + lap * lapKm }))).flat();
}

const COURSE_STEP_M = 100;
const MAX_POINTS = 500;

/** The hills in a track: its height every 100 m (further apart on a long one), smoothed, as a watch's height jumps about. Null without height. */
export function courseFrom(points: CoursePoint[]): RaceCourse | null {
    const known = points.filter(p => p.ele != null && Number.isFinite(p.ele));
    const lengthM = Math.round((points[points.length - 1]?.distanceKm ?? 0) * 1000);
    if (known.length < 2 || lengthM < 100) return null;
    const count = Math.min(MAX_POINTS, Math.max(2, Math.round(lengthM / COURSE_STEP_M) + 1));
    const step = lengthM / (count - 1);
    let at = 0;
    const raw = Array.from({ length: count }, (_, i) => {
        const km = i * step / 1000;
        while (at < known.length - 2 && known[at + 1]!.distanceKm < km) at++;
        const a = known[at]!, b = known[at + 1]!, wide = b.distanceKm - a.distanceKm;
        return a.ele! + (b.ele! - a.ele!) * (wide > 0 ? Math.max(0, Math.min(1, (km - a.distanceKm) / wide)) : 0);
    });
    return { lengthM, heightsM: raw.map((_, i) => { const near = raw.slice(Math.max(0, i - 1), i + 2); return Math.round(near.reduce((a, b) => a + b, 0) / near.length); }) };
}

export const climbOf = (course: RaceCourse) => course.heightsM.reduce((sum, h, i, all) => sum + Math.max(0, i ? h - all[i - 1]! : 0), 0);

// ── After the race ────────────────────────────────────────────────────────────

/** The race among that day's workouts: its time, and its legs for a triathlon (one workout or one for each leg). Null without one. */
export function resultFromLogs(race: Race, logs: (Log & { id: string })[], sports: ReadonlyMap<string, string>): RaceResult | null {
    const empty: RaceResult = { seconds: 0, swimSeconds: null, transition1Seconds: null, bikeSeconds: null, transition2Seconds: null, runSeconds: null, feel: null, workoutId: null };
    const day = logs.filter(isWorkout).filter(l => isoDate(new Date(l.loggedAt)) === race.date).map(l => ({ id: l.id, totals: sportTotals(l, sports) }));
    if (race.sport === "Triathlon") {
        const longest = (sport: PlanSport) => day.flatMap(l => l.totals.get(sport)?.seconds ? [{ id: l.id, seconds: l.totals.get(sport)!.seconds }] : []).sort((a, b) => b.seconds - a.seconds)[0];
        const [swim, bike, run] = [longest("Swim"), longest("Ride"), longest("Run")];
        if (!swim && !bike && !run) return null;
        const t1 = (race.transition1Minutes ?? 0) * 60, t2 = (race.transition2Minutes ?? 0) * 60;
        return { ...empty, swimSeconds: swim?.seconds ?? null, bikeSeconds: bike?.seconds ?? null, runSeconds: run?.seconds ?? null, workoutId: run?.id ?? bike?.id ?? swim!.id,
            transition1Seconds: t1 || null, transition2Seconds: t2 || null, seconds: (swim?.seconds ?? 0) + (bike?.seconds ?? 0) + (run?.seconds ?? 0) + t1 + t2 };
    }
    const sport: PlanSport = race.sport === "Running" ? "Run" : "Ride";
    // The one nearest to the race's distance: a warm-up logged on its own isn't it.
    const off = (km: number) => race.distanceKm && km ? Math.abs(Math.log(km / race.distanceKm)) : 0;
    const best = day.flatMap(l => l.totals.get(sport)?.seconds ? [{ id: l.id, ...l.totals.get(sport)! }] : [])
        .sort((a, b) => off(a.km) - off(b.km) || b.seconds - a.seconds)[0];
    return best ? { ...empty, seconds: best.seconds, workoutId: best.id } : null;
}

const totalKm = (r: Race) => r.sport === "Triathlon" ? (r.swimKm ?? 0) + (r.bikeKm ?? 0) + (r.runKm ?? 0) : r.distanceKm ?? 0;

/** Races of the same sport and distance (within a tenth) with a result, newest first. */
export const earlierRaces = (race: Race, races: Race[]) => races.filter(r => r.id !== race.id && r.result && r.sport === race.sport && r.date < race.date
    && totalKm(r) > 0 && Math.abs(totalKm(r) / totalKm(race) - 1) <= 0.1).sort((a, b) => b.date.localeCompare(a.date));
