import type { Race } from "../cardio-fuel/api.ts";
import type { Exercise } from "../exercises/api.ts";
import type { LoggedWorkout, SetMarker } from "../logbook/api.ts";
import { saveProgram, setProgramStart } from "../programs/api.ts";
import { isIntervals } from "../programs/lifting.ts";
import { exerciseFor } from "../programs/raceGoal.ts";
import type { ProgramData, ProgramDayData } from "../programs/types.ts";
import { createTemplate, type PlannedSet, type WorkoutTemplate } from "../templates/api.ts";
import type { PlannedSession, PlanSport, PlanVersion, SessionKind } from "./racePlan.ts";
import { formatDuration } from "../../utils/workoutUtils.ts";
import { usualPace } from "./raceMath.ts";
import { t } from "../../i18n/index.ts";

const NAMES: Record<PlanSport, Record<SessionKind, string>> = {
    Run: { easy: t("Easy run"), long: t("Long run"), intervals: t("Run intervals") },
    Ride: { easy: t("Easy ride"), long: t("Long ride"), intervals: t("Ride intervals") },
    Swim: { easy: t("Easy swim"), long: t("Long swim"), intervals: t("Swim intervals") },
};
export const sessionName = (s: Pick<PlannedSession, "sport" | "kind">) => NAMES[s.sport][s.kind];

type Planned = Omit<PlannedSet, "order">;
const set = (distance: number, zone: number | null, marker: SetMarker | null = null): Planned =>
    ({ type: "Cardio", reps: null, duration: null, distance, distanceUnit: "km", marker, target: zone ? { kind: "HeartRateZone", value: zone } : null });
const repeat = (times: number, work: number, rest: number) => Array.from({ length: times }, () => [set(work, 4), set(rest, null, "Recovery")]).flat();

/** About how long a set takes at their usual pace: the fast parts quicker, the recoveries slower. */
const timed = (s: Planned, pace: number): Planned => {
    const seconds = Math.round(s.distance! * pace * (s.target?.value === 4 ? 0.85 : s.marker === "Recovery" ? 1.2 : 1));
    return { ...s, duration: formatDuration(Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60) };
};

/** A session as sets: easy and long are one stretch in zone 2; the intervals add up to `INTERVALS_KM`. */
export function setsFor({ sport, kind }: PlannedSession, km: number, pace: number): PlannedSet[] {
    const sets = kind !== "intervals" ? [set(km, 2)]
        : sport === "Run" ? [set(2, null, "WarmUp"), ...repeat(5, 0.6, 0.2), set(1, null, "CoolDown")]
        : sport === "Ride" ? [set(6, null, "WarmUp"), ...repeat(4, 3, 1), set(3, null, "CoolDown")]
        : [set(0.3, null, "WarmUp"), ...repeat(10, 0.08, 0.02), set(0.2, null, "CoolDown")];
    return sets.map((s, i) => ({ ...timed(s, pace), order: i + 1 }));
}

/** One of their templates that is this session already: made for an earlier race. */
const existing = (session: PlannedSession, templates: WorkoutTemplate[], exerciseId: string) => templates.find(entry => entry.name === sessionName(session)
    && entry.exercises.length === 1 && entry.exercises[0]!.exerciseId === exerciseId && (entry.exercises[0]!.sets.length === 1) === (session.kind !== "intervals")
    && (session.kind !== "intervals" || isIntervals(entry)));

/** The sports of the plan that have no exercise to log them under. */
export const missingSports = (sessions: PlannedSession[], exercises: Exercise[], logs: LoggedWorkout[]) =>
    [...new Set(sessions.map(s => s.sport))].filter(sport => !exerciseFor(sport, exercises, logs));

/** Saves the plan: the templates it needs, the program with every session's distance, and its start, aimed at the race. */
export async function createPlan({ race, version, sessions, lifting, rehearse, templates, exercises, logs, today }: {
    race: Race;
    version: PlanVersion;
    sessions: PlannedSession[];
    /** The days of lifting. */
    lifting: ProgramDayData[];
    /** Practise the race's fuel on the long session. */
    rehearse: boolean;
    templates: WorkoutTemplate[];
    exercises: Exercise[];
    logs: LoggedWorkout[];
    today: string;
}): Promise<ProgramData> {
    const made = new Map<string, string>(), sports = new Map(exercises.flatMap(e => e.discipline ? [[e.id, e.discipline] as const] : []));
    const days: ProgramDayData[] = [...lifting];
    for (const session of sessions) {
        const name = sessionName(session), exercise = exerciseFor(session.sport, exercises, logs);
        if (!exercise) throw new Error(t("There's no exercise to log this sport under."));
        let id = made.get(name) ?? existing(session, templates, exercise.id)?.id;
        if (!id) {
            const km = version.weeks[0]!.distances?.find(d => d.weekday === session.weekday)?.km ?? version.weeks[1]?.distances?.find(d => d.weekday === session.weekday)?.km ?? 5;
            id = await createTemplate(name, [{ exerciseId: exercise.id, order: 1, sets: setsFor(session, km, usualPace(session.sport, logs, sports, today)) }]);
        }
        made.set(name, id);
        const long = session.kind === "long" && session.sport !== "Swim";
        days.push({ weekday: session.weekday, templateId: id, longRun: long, fuelRehearsal: long && rehearse, lighterLegs: false });
    }
    const program = await saveProgram(null, { name: race.name, days, weeks: version.weeks });
    return setProgramStart(program.id, { startDate: version.start, repeats: false, raceId: race.id });
}
