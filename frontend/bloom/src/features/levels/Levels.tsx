import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { usePreferences } from "../../context/PreferencesContext.tsx";
import { t, tn } from "../../i18n/index.ts";
import { ageOn } from "../../utils/norms.ts";
import { formatClock } from "../activity/activityData.ts";
import type { EffortRecord } from "../activity/bestEfforts.ts";
import { getMe, peekMe } from "../auth/api.ts";
import { localToday } from "../body/api.ts";
import { getLiftSeries, type LiftSession } from "../insights/api.ts";
import { useLoad } from "../insights/metric/useLoad.ts";
import { aheadOf } from "./level.ts";
import LevelMark from "./LevelMark.tsx";
import { hasLiftStandards, hasRunStandards, liftDeciles, liftStandards, runStandard, runStandards } from "./standards.ts";

const kg = (v: number) => `${v.toLocaleString("en-US", { maximumFractionDigits: 1 })} kg`;

/** As high as the mark, so nothing moves when it arrives. */
const Waiting = () => <span className="level-mark skeleton" aria-hidden />;
const Missing = ({ children }: { children: ReactNode }) => <Link to="/profile/body" className="level-missing">{children}</Link>;

/** The most weight you ever lifted, and with the most reps if you did it more than once. */
const prOf = (sessions: LiftSession[]) => sessions.reduce<LiftSession | null>((b, s) =>
    (!b || s.heaviestKg > b.heaviestKg || (s.heaviestKg === b.heaviestKg && s.repsAtHeaviest > b.repsAtHeaviest) ? s : b), null);

/** The level of a squat, bench press or deadlift: of your PR as you lifted it, not an estimate, for the age you had that day. */
export function LiftLevel({ exerciseId, name }: { exerciseId: string; name: string }) {
    const on = usePreferences().preferences.feedback.peerComparison && hasLiftStandards(exerciseId);
    const today = localToday();
    const me = useLoad(on ? "peer-profile" : null, getMe, peekMe);
    const all = useLoad(on ? `level:${exerciseId}:${today}` : null, () => getLiftSeries(exerciseId, null, today));
    if (!on || me.error || all.error) return null;
    if (!me.data || !all.data) return <Waiting />;
    const pr = prOf(all.data.sessions);
    if (!pr) return null;
    const { sex, birthDate, weight } = me.data, age = birthDate ? ageOn(birthDate, new Date(`${pr.date}T12:00`)) : null;
    if (!sex || age == null || !weight) return <Missing>{t("Add your sex, birth date and weight to see your level")}</Missing>;
    const deciles = liftDeciles(exerciseId, sex, age, weight);
    if (!deciles) return null;
    const ahead = aheadOf(pr.heaviestKg, deciles);
    return <LevelMark title={name} value={pr.heaviestKg} standards={liftStandards(deciles)} format={kg} formatGap={kg} source={tn(pr.repsAtHeaviest, "Your PR, {count} rep", "Your PR, {count} reps")}
        compared={ahead == null ? t("Compared with people of your sex, age and weight who compete.")
            : t("Stronger than {percent}% of the people of your sex, age and weight who compete.", { percent: ahead })} />;
}

/** The level of your fastest time over a distance, for the age you had that day. */
export function RunLevel({ record }: { record: EffortRecord }) {
    const on = usePreferences().preferences.feedback.peerComparison;
    const distance = on && record.sport === "Running" && hasRunStandards(record.key) ? record.key : null;
    const me = useLoad(distance ? "peer-profile" : null, getMe, peekMe);
    if (!distance || me.error) return null;
    if (!me.data) return <Waiting />;
    const { sex, birthDate } = me.data, age = birthDate ? ageOn(birthDate, new Date(record.best.startedAt)) : null;
    if (!sex || age == null) return <Missing>{t("Add your sex and birth date to see your level")}</Missing>;
    const fastest = runStandard(distance, sex, age), time = record.best.effort.durationS;
    if (!fastest) return null;
    return <LevelMark cardio title={record.label} value={time} standards={runStandards(fastest)} format={formatClock} formatGap={formatClock} source={t("Your best time")}
        compared={t("{percent}% of world-record speed for your sex and age.", { percent: Math.round((100 * fastest) / time) })} />;
}
