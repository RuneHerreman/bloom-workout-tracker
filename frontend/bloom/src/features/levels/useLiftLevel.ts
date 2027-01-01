import { usePreferences } from "../../context/PreferencesContext.tsx";
import { ageOn } from "../../utils/norms.ts";
import { getMe, peekMe } from "../auth/api.ts";
import { localToday } from "../body/api.ts";
import { getLiftSeries, type LiftSession } from "../insights/api.ts";
import { useLoad } from "../insights/metric/useLoad.ts";
import { hasLiftStandards, liftDeciles, liftStandards } from "./standards.ts";
import type { Standards } from "./level.ts";

export type LiftLevelState =
    /** Turned off, not one of the lifts with a level, or nothing to go by. */
    | { state: "none" }
    | { state: "waiting" }
    /** The profile lacks what it takes. */
    | { state: "missing" }
    | { state: "ready"; pr: LiftSession; standards: Standards; deciles: readonly number[] };

/** The most weight you ever lifted, and with the most reps if you did it more than once. */
const prOf = (sessions: LiftSession[]) => sessions.reduce<LiftSession | null>((b, s) =>
    (!b || s.heaviestKg > b.heaviestKg || (s.heaviestKg === b.heaviestKg && s.repsAtHeaviest > b.repsAtHeaviest) ? s : b), null);

/** The level of a squat, bench press or deadlift: of your PR as you lifted it, not an estimate, for the age you had that day. */
export function useLiftLevel(exerciseId: string): LiftLevelState {
    const on = usePreferences().preferences.feedback.peerComparison && hasLiftStandards(exerciseId);
    const today = localToday();
    const me = useLoad(on ? "peer-profile" : null, getMe, peekMe);
    const all = useLoad(on ? `level:${exerciseId}:${today}` : null, () => getLiftSeries(exerciseId, null, today));
    if (!on || me.error || all.error) return { state: "none" };
    if (!me.data || !all.data) return { state: "waiting" };
    const pr = prOf(all.data.sessions);
    if (!pr) return { state: "none" };
    const { sex, birthDate, weight } = me.data, age = birthDate ? ageOn(birthDate, new Date(`${pr.date}T12:00`)) : null;
    if (!sex || age == null || !weight) return { state: "missing" };
    const deciles = liftDeciles(exerciseId, sex, age, weight);
    return deciles ? { state: "ready", pr, standards: liftStandards(deciles), deciles } : { state: "none" };
}
