import { daysUntil, maxNextKm, WEEKDAYS } from "../programs/programMath.ts";
import type { ProgramWeekData } from "../programs/types.ts";
import type { Race, RaceEffort } from "../cardio-fuel/api.ts";
import { mondayOf, shiftDate } from "../food/timeline.ts";

// A plan built from what someone does now, counted back from race day. Starting points from common coaching practice and the
// taper research (8 to 14 days, 41 to 60% less volume, the same intensity: Bosquet 2007, PLOS ONE 0282838 from 2023); see .agents/docs/races.md.

export type PlanSport = "Run" | "Ride" | "Swim";
export type SessionKind = "long" | "easy" | "intervals";
export interface PlannedSession { weekday: string; sport: PlanSport; kind: SessionKind }

/** What someone did lately: km a week over the last four weeks, and the longest of the last 30 days. */
export type Recent = Record<PlanSport, { weekKm: number; longestKm: number }>;

/** Under this many weeks there's no time to get fitter: stay fit and taper. */
export const MIN_BUILD_WEEKS = 6;
export const MAX_WEEKS = 16;
/** A long session grows by at most this over the longest of the last 30 days (Frandsen 2025, BJSM). */
const LONG_GROWTH = 1.1;
const RECOVERY = 0.7;
const RECOVERY_EVERY = 4;
/** What the last weeks keep of the biggest one. */
const TAPER: Record<number, number[]> = { 1: [0.5], 2: [0.65, 0.45] };

/** What to start from without a history, and the weekly and longest km that prepare well for a distance. */
const START_KM: Record<PlanSport, number> = { Run: 9, Ride: 40, Swim: 1.5 };
const TARGETS: Record<PlanSport, { km: number; week: number; long: number; weeks: number }[]> = {
    Run: [{ km: 5, week: 30, long: 10, weeks: 8 }, { km: 10, week: 40, long: 14, weeks: 10 }, { km: 21.1, week: 50, long: 19, weeks: 12 }, { km: 42.2, week: 65, long: 32, weeks: 16 }],
    Ride: [{ km: 20, week: 70, long: 35, weeks: 8 }, { km: 40, week: 110, long: 55, weeks: 10 }, { km: 100, week: 190, long: 90, weeks: 12 }, { km: 180, week: 280, long: 150, weeks: 16 }],
    Swim: [{ km: 0.75, week: 3, long: 1.2, weeks: 8 }, { km: 1.5, week: 5, long: 2.2, weeks: 10 }, { km: 1.9, week: 6.5, long: 2.6, weeks: 12 }, { km: 3.8, week: 9, long: 4, weeks: 16 }],
};
/** A race for fun needs less than one you go all out in. */
const EFFORT: Record<RaceEffort, number> = { AllOut: 1, Steady: 0.85, ForFun: 0.7 };

/** Between the two nearest distances; beyond them the nearest. */
export function targetsFor(sport: PlanSport, km: number): { week: number; long: number; weeks: number } {
    const list = TARGETS[sport], after = list.findIndex(entry => entry.km >= km);
    if (after === 0) return list[0]!;
    if (after < 0) return list[list.length - 1]!;
    const a = list[after - 1]!, b = list[after]!, share = (km - a.km) / (b.km - a.km);
    const mix = (x: number, y: number) => x + (y - x) * share;
    return { week: mix(a.week, b.week), long: mix(a.long, b.long), weeks: Math.round(mix(a.weeks, b.weeks)) };
}

/** The sports of a race and how far each goes. */
export function raceSports(race: Pick<Race, "sport" | "distanceKm" | "swimKm" | "bikeKm" | "runKm">): { sport: PlanSport; km: number }[] {
    const legs = race.sport === "Triathlon" ? [["Swim", race.swimKm], ["Ride", race.bikeKm], ["Run", race.runKm]] as const
        : [[race.sport === "Running" ? "Run" : "Ride", race.distanceKm]] as const;
    return legs.flatMap(([sport, km]) => km ? [{ sport, km }] : []);
}

/** How many weeks a full build-up to it takes. */
export const fullWeeks = (race: Parameters<typeof raceSports>[0]) => Math.max(...raceSports(race).map(s => targetsFor(s.sport, s.km).weeks));

/** A long race needs two weeks to come down from, a short one is fine with one. */
export const taperWeeks = (race: Pick<Race, "minutes">) => race.minutes > 90 ? 2 : 1;

interface Curve { weekKm: number; longKm: number; easy: boolean }

/** One sport's weeks: up by at most 10%, easier every fourth, down at the end. */
function curve(weeks: number, now: { weekKm: number; longestKm: number }, target: { week: number; long: number }, opts: {
    taper: number; build: boolean; sessions: number; /** Weeks with another race in them: kept light. */ light: ReadonlySet<number>; start: number;
}): Curve[] {
    const first = Math.max(now.weekKm, opts.start);
    const peak = opts.build ? Math.max(first, target.week) : first;
    const share = opts.sessions <= 1 ? 1 : opts.sessions === 2 ? 0.6 : 0.45;
    const taper = Math.min(opts.taper, weeks);
    const out: Curve[] = [];
    let last = first, since = 0;
    for (let i = 0; i < weeks; i++) {
        const left = weeks - i;
        if (left <= taper) {
            const keep = TAPER[taper]![taper - left]!;
            out.push({ weekKm: last * keep, longKm: Math.min(last * share, Math.max(target.long, now.longestKm)) * keep, easy: true });
            continue;
        }
        since++;
        const easy = opts.light.has(i) || (opts.build && since === RECOVERY_EVERY && left > taper + 1);
        if (!easy && i > 0) last = Math.min(peak, last * 1.1);
        if (easy) since = 0;
        const weekKm = easy ? last * RECOVERY : last;
        // The longest of the weeks before it, this month's own runs as long as they're in those 30 days.
        const recent = Math.max(i < RECOVERY_EVERY ? now.longestKm : 0, ...out.slice(-RECOVERY_EVERY).map(w => w.longKm));
        out.push({ weekKm, longKm: Math.min(weekKm * share, Math.max(target.long, now.longestKm), recent ? recent * LONG_GROWTH : Infinity), easy });
    }
    return out;
}

/** Runs and rides in halves of a kilometre (rides whole ones), short weeks and swims in tenths. */
const stepFor = (sport: PlanSport, weekKm: number) => sport === "Swim" || weekKm < 15 ? 0.1 : sport === "Ride" && weekKm >= 60 ? 1 : 0.5;
const tidy = (km: number) => Math.round(km * 10) / 10;

/** What the intervals template adds up to; a week asks for more or fewer repeats. */
export const INTERVALS_KM: Record<PlanSport, number> = { Run: 7, Ride: 25, Swim: 1.5 };

/** A week's km over its sessions: the long one, the rest evenly. */
function spread(sport: PlanSport, week: Curve, sessions: PlannedSession[]): { weekday: string; km: number }[] {
    const step = stepFor(sport, week.weekKm), steps = (km: number) => Math.floor(km / step + 1e-6);
    const long = sessions.find(s => s.kind === "long"), others = sessions.filter(s => s !== long);
    let left = steps(week.weekKm);
    const out: { weekday: string; km: number }[] = [];
    if (long) {
        const km = Math.max(1, Math.min(left, steps(week.longKm)));
        out.push({ weekday: long.weekday, km: tidy(km * step) });
        left -= km;
    }
    others.forEach((s, i) => {
        const km = Math.max(1, Math.floor(left / others.length) + (i < left % others.length ? 1 : 0));
        out.push({ weekday: s.weekday, km: tidy(km * step) });
    });
    return out;
}

/** The plan's weeks: what every session's distance is, and each week's total when there's one sport. */
export function planWeeks({ weeks, race, recent, sessions, light = new Set(), raceWeekday, build = weeks >= MIN_BUILD_WEEKS }: {
    weeks: number;
    race: Pick<Race, "sport" | "distanceKm" | "swimKm" | "bikeKm" | "runKm" | "minutes" | "effort">;
    recent: Recent;
    sessions: PlannedSession[];
    /** Weeks (from 0) to keep light: another race is in them. */
    light?: ReadonlySet<number>;
    /** Nothing is planned from this day of the last week on. */
    raceWeekday: string;
    build?: boolean;
}): ProgramWeekData[] {
    const sports = raceSports(race).filter(s => sessions.some(x => x.sport === s.sport));
    const curves = sports.map(({ sport, km }) => {
        const goal = targetsFor(sport, km), own = sessions.filter(s => s.sport === sport);
        return { sport, own, weeks: curve(weeks, recent[sport], { week: goal.week * EFFORT[race.effort], long: goal.long }, {
            taper: taperWeeks(race), build, sessions: own.length, light, start: START_KM[sport],
        }) };
    });
    const before = WEEKDAYS.indexOf(raceWeekday as typeof WEEKDAYS[number]);
    let previous: number | null = null;
    return Array.from({ length: weeks }, (_, i) => {
        const raceWeek = i === weeks - 1;
        const easy = curves.some(c => c.weeks[i]!.easy);
        const distances = curves.flatMap(c => {
            const week = { ...c.weeks[i]! };
            // Rounding must not make it grow by more than the 10% the plan promises.
            if (curves.length === 1 && previous != null) week.weekKm = Math.min(week.weekKm, maxNextKm(previous));
            return spread(c.sport, week, c.own);
        }).filter(d => !raceWeek || WEEKDAYS.indexOf(d.weekday as typeof WEEKDAYS[number]) < before);
        const total = tidy(distances.reduce((n, d) => n + d.km, 0));
        const cardioKm = curves.length === 1 && total > 0 ? total : null;
        if (!easy && cardioKm) previous = cardioKm;
        return { rir: null, repsDelta: 0, setDelta: 0, deload: easy, cardioKm, distances };
    });
}

export interface PlanVersion {
    /** `full`: there's time for all of it. `squeezed`: from your own level, up as far as the time allows. `partway`: the last weeks of the full plan. `taper`: stay fit. */
    kind: "full" | "squeezed" | "partway" | "taper";
    /** A Monday, or today when race week is that close. */
    start: string;
    weeks: ProgramWeekData[];
}

export const weeksBetween = (from: string, to: string) => Math.round(daysUntil(mondayOf(to), mondayOf(from)) / 7) + 1;

/** The ways to get from today to the race. More than one only when there's less time than the full plan takes: then it's the user's choice. */
export function planVersions({ race, today, recent, sessions, others = [] }: {
    race: Race;
    today: string;
    recent: Recent;
    sessions: PlannedSession[];
    /** Other races: one you go all out in keeps its week light. */
    others?: Pick<Race, "id" | "date" | "effort">[];
}): PlanVersion[] {
    const monday = mondayOf(today), next = monday === today ? today : shiftDate(monday, 7);
    const from = next > race.date || weeksBetween(next, race.date) < 2 ? today : next;
    const time = weeksBetween(from, race.date), full = Math.min(MAX_WEEKS, fullWeeks(race));
    const raceWeekday = weekdayOf(race.date);
    const light = (start: string, weeks: number) => new Set(others.filter(o => o.id !== race.id && o.effort === "AllOut" && o.date >= start && o.date < race.date)
        .map(o => weeksBetween(start, o.date) - 1).filter(i => i < weeks - 1));
    const make = (kind: PlanVersion["kind"], start: string, weeks: number): PlanVersion =>
        ({ kind, start, weeks: planWeeks({ weeks, race, recent, sessions, light: light(start, weeks), raceWeekday, build: kind !== "taper" }) });
    if (time < MIN_BUILD_WEEKS) return [make("taper", from, time)];
    if (time >= full) {
        // From a low start it takes longer to get there: use the time there is.
        const sport = raceSports(race)[0]!, goal = targetsFor(sport.sport, sport.km).week * EFFORT[race.effort];
        const needed = Math.ceil(Math.log(Math.max(1, goal / Math.max(recent[sport.sport].weekKm, START_KM[sport.sport]))) / Math.log(1.1) * 4 / 3) + taperWeeks(race) + 1;
        const length = Math.min(time, MAX_WEEKS, Math.max(full, needed));
        return [make("full", length === time ? from : shiftDate(mondayOf(race.date), -7 * (length - 1)), length)];
    }
    const whole = make("full", shiftDate(mondayOf(race.date), -7 * (full - 1)), full);
    return [make("squeezed", from, time), { kind: "partway", start: from, weeks: whole.weeks.slice(full - time) }];
}

export const weekdayOf = (date: string): string => WEEKDAYS[daysUntil(date, mondayOf(date))]!;

/** What a plan comes down to. */
export function planSummary(weeks: ProgramWeekData[], sessions: PlannedSession[], sport: PlanSport): { first: number; peak: number; longest: number } {
    const days = new Set(sessions.filter(s => s.sport === sport).map(s => s.weekday));
    const own = weeks.map(w => (w.distances ?? []).filter(d => days.has(d.weekday)).map(d => d.km));
    const totals = own.map(km => tidy(km.reduce((a, b) => a + b, 0)));
    return { first: totals[0] ?? 0, peak: Math.max(0, ...totals), longest: Math.max(0, ...own.flat()) };
}

const around = (a: number, b: number) => Math.min((a - b + 7) % 7, (b - a + 7) % 7);

/**
 * What to do on the days picked for cardio. The long one is at the weekend when that's a day; intervals as far from it as
 * possible, and only from three days and a base. A triathlon fills the days in order of what it can't do without.
 */
export function assignSessions(weekdays: string[], race: Parameters<typeof raceSports>[0], recent: Recent): PlannedSession[] {
    const days = WEEKDAYS.flatMap((w, i) => weekdays.includes(w) ? [i] : []);
    const sports = raceSports(race).map(s => s.sport);
    if (days.length === 0 || sports.length === 0) return [];
    const take = (pick: number | undefined) => { if (pick == null) return null; days.splice(days.indexOf(pick), 1); return pick; };
    const weekend = () => take([6, 5].find(d => days.includes(d)) ?? days[days.length - 1]);
    const farthest = (from: number) => take([...days].sort((a, b) => around(b, from) - around(a, from) || a - b)[0]);
    const out: { day: number; sport: PlanSport; kind: SessionKind }[] = [];
    if (sports.length === 1) {
        const sport = sports[0]!, long = weekend()!;
        out.push({ day: long, sport, kind: "long" });
        if (days.length >= 2 && recent[sport].weekKm >= INTERVALS_KM[sport] * 2.5) out.push({ day: farthest(long)!, sport, kind: "intervals" });
        days.forEach(day => out.push({ day, sport, kind: "easy" }));
    } else {
        const order: [PlanSport, SessionKind][] = [["Run", "long"], ["Ride", "long"], ["Swim", "long"], ["Run", "easy"], ["Swim", "easy"], ["Ride", "easy"], ["Run", "easy"]];
        const wanted = order.filter(([sport]) => sports.includes(sport)).slice(0, days.length);
        for (const [sport, kind] of wanted) {
            // The long run and ride take the weekend; after that each sport as far from its other day as it can be.
            const own = out.find(s => s.sport === sport);
            const day = kind === "long" && sport !== "Swim" ? weekend() : farthest(own?.day ?? out[0]!.day);
            out.push({ day: day!, sport, kind });
        }
    }
    return out.sort((a, b) => a.day - b.day).map(({ day, ...s }) => ({ weekday: WEEKDAYS[day]!, ...s }));
}
