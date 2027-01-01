import { useMemo, useState } from "react";
import Button from "../../components/ui/Button.tsx";
import type { Race } from "../cardio-fuel/api.ts";
import type { Exercise } from "../exercises/api.ts";
import type { LoggedWorkout } from "../logbook/api.ts";
import { hasLegs, legExercises, LEGS_BEFORE_RACE_DAYS, liftingAdvice } from "../programs/lifting.ts";
import { daysUntil, weekSlots } from "../programs/programMath.ts";
import type { SessionPlans } from "../programs/sessionMatch.ts";
import type { CreateProgramBody, ProgramData } from "../programs/types.ts";
import LiftingNote from "./LiftingNote.tsx";
import { recentTraining } from "./raceMath.ts";
import { missedWeek, rebuiltWeeks } from "./rebuild.ts";
import { raceDate } from "./raceText.ts";
import { t } from "../../i18n/index.ts";
import "./races.css";

const isLeft = (key: string) => { try { return !!localStorage.getItem(key); } catch { return false; } };

/** What Bloom proposes on a running plan: a rebuild after a missed week, lifting out of the way of a hard run, no legs right before the race. One at a time, and never by itself. */
export default function PlanProposals({ program, race, logs, exercises, plans, today, onChange, onSkip }: {
    program: ProgramData;
    race: Race | null;
    logs: LoggedWorkout[];
    exercises: Exercise[];
    plans: SessionPlans;
    today: string;
    onChange: (body: CreateProgramBody) => Promise<void>;
    onSkip: (plannedOn: string) => void;
}) {
    const [, setVersion] = useState(0);
    const [busy, setBusy] = useState(false);
    const legs = useMemo(() => legExercises(exercises), [exercises]);
    const leave = (key: string) => { try { localStorage.setItem(key, "1"); } catch { /* asked again next time */ } setVersion(v => v + 1); };
    async function change(key: string, body: Partial<CreateProgramBody>) {
        setBusy(true);
        try { await onChange({ name: program.name, days: program.days, weeks: program.weeks, ...body }); leave(key); } finally { setBusy(false); }
    }

    const missed = race && missedWeek(program, logs, today, plans);
    const missedKey = `bloom.plan.missed.${program.id}.${missed}`;
    if (race && missed && !isLeft(missedKey)) return (
        <div className="ui-panel plan-note-card" role="group" aria-label={t("A missed week")}>
            <p>{t("You missed the week of {date}. Rebuild the weeks to {name} from where you are now?", { date: raceDate(missed), name: race.name })}</p>
            <div className="plan-note-actions">
                <Button variant="ghost" size="sm" disabled={busy} onClick={() => leave(missedKey)}>{t("Keep the plan")}</Button>
                <Button variant="secondary" size="sm" busy={busy} onClick={() => void change(missedKey, { weeks: rebuiltWeeks(program, race, recentTraining(logs, plans.sports, today), today, plans) })}>{t("Rebuild")}</Button>
            </div>
        </div>
    );

    const close = race && weekSlots(program, today, logs, today, plans).find(s => s.status === "planned" && s.date >= today
        && daysUntil(race.date, s.date) <= LEGS_BEFORE_RACE_DAYS && hasLegs(plans.templates.get(s.templateId), legs));
    const closeKey = `bloom.plan.legs.${program.id}.${close?.plannedOn}`;
    if (race && close && !isLeft(closeKey)) return (
        <div className="ui-panel plan-note-card" role="group" aria-label={t("Legs before a hard session")}>
            <p>{t("{name} is close to {race}. Skip it, so your legs are fresh?", { name: plans.templates.get(close.templateId)?.name ?? "", race: race.name })}</p>
            <div className="plan-note-actions">
                <Button variant="ghost" size="sm" onClick={() => leave(closeKey)}>{t("Leave it")}</Button>
                <Button variant="secondary" size="sm" onClick={() => onSkip(close.plannedOn)}>{t("Skip it")}</Button>
            </div>
        </div>
    );

    const advice = liftingAdvice(program.days, plans.templates, legs);
    const adviceKey = advice && `bloom.plan.lifting.${program.id}.${advice.kind}.${advice.weekday}`;
    if (!advice || isLeft(adviceKey!)) return null;
    return <LiftingNote advice={advice} templates={plans.templates} busy={busy} onDecline={() => leave(adviceKey!)} onAccept={days => void change(adviceKey!, { days })} />;
}
