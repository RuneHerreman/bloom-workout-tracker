import { useEffect, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { Play as PlayIcon } from "../../components/icons/index.tsx";
import Button from "../../components/ui/Button.tsx";
import MoreLink from "../../components/ui/MoreLink.tsx";
import { useFeature } from "../../context/PreferencesContext.tsx";
import { shiftDate, mondayOf } from "../food/timeline.ts";
import { localToday } from "../body/api.ts";
import { getLogs } from "../logbook/api.ts";
import type { WorkoutTemplate } from "../templates/api.ts";
import { getPrograms, getSessionPlans, moveProgramWorkout } from "./api.ts";
import { lastUser } from "../auth/api.ts";
import { createSwrCache } from "../../utils/swrCache.ts";
import { useSwr } from "../../utils/useSwr.ts";
import { activeProgram, isTrained, partlyText, weekOf, weekSlots, type Slot } from "./programMath.ts";
import type { ProgramData } from "./types.ts";
import { useSickPeriods, useSickVersion } from "../sick-days/api.ts";
import { sickBetween } from "../sick-days/sickDays.ts";
import "./programs.css";
import {t} from "../../i18n/index.ts";

/** `on`: the day it was worked out for; `today` is null without a running program. */
interface ProgramDay { on: string; today: Today | null }

/** The last answer, so a return to the dashboard shows the program at once; any write drops it. */
const programCache = createSwrCache<ProgramDay>("dashboard-program");

interface Today {
    program: ProgramData; week: number; deload: boolean; slots: Slot[]; templates: WorkoutTemplate[];
    /** Yesterday's planned workouts that weren't done: move, skip or leave (#352). */
    missed: Slot[];
}

const leftKey = (plannedOn: string) => `program-missed-left:${plannedOn}`;

/** The Today card's workout while a program runs (#156); without one, `children` ("Up next") as before. `placeholder` until that's known. */
function ProgramToday({ children, placeholder, onReady }: { children: ReactNode; placeholder: ReactNode; onReady: () => void }) {
    const on = useFeature("programs");
    const navigate = useNavigate();
    const date = localToday();
    // Bumped after a move or skip, so the card asks again.
    const [version, setVersion] = useState(0);
    const sickVersion = useSickVersion();
    const sick = useSickPeriods();
    const { data, failed } = useSwr(programCache, on ? lastUser()?.id : undefined, async (): Promise<ProgramDay> => {
        const [programs, plans, logs] = await Promise.all([getPrograms(), getSessionPlans(), getLogs()]);
        const program = activeProgram(programs), week = program && weekOf(program, date);
        if (!program || !week) return { on: date, today: null };
        const slots = weekSlots(program, date, logs, date, plans).filter(s => s.date === date && s.status !== "skipped");
        const yesterday = shiftDate(date, -1);
        const missed = weekSlots(program, yesterday, logs, date, plans)
            .filter(s => s.date === yesterday && s.status === "missed" && !localStorage.getItem(leftKey(s.plannedOn)));
        return { on: date, today: {
            program, week: week.number, deload: week.plan.deload, slots, missed,
            templates: [...plans.templates.values()].filter(entry => [...slots, ...missed].some(s => s.templateId === entry.id)),
        } };
    }, [date, version, sickVersion]);
    // Yesterday's answer, kept by a tab that stayed open, says nothing about today.
    const known = data?.on === date ? data : undefined;
    const ready = !!known || failed;
    useEffect(() => { if (ready) onReady(); }, [ready, onReady]);

    if (!on) return children;
    if (!ready) return placeholder;
    const today = known?.today;
    if (!today) return children;
    const length = today.program.weeks.length;
    const nameOf = (slot: Slot) => today.templates.find(entry => entry.id === slot.templateId)?.name;
    const again = () => setVersion(v => v + 1);
    // Only a day of this week can be moved to today.
    const canMoveToToday = (slot: Slot) => mondayOf(slot.plannedOn) === mondayOf(date);
    return (
        <section className="up-next program-today" aria-label={t("Today's program")}>
            <p className="up-next-label">{[t("Week {week}/{length}", { week: today.week, length }), today.deload ? t("Deload") : ""].filter(Boolean).join(" · ")}</p>
            {/* While sick, the sick card is where they're skipped. */}
            {today.missed.filter(slot => !sickBetween(sick, slot.date, slot.date)).map(slot => (
                <div key={slot.plannedOn} className="program-nudge" role="group" aria-label={t("Yesterday's session")}>
                    <p className="program-muted">{t("You didn't do “{name}” yesterday.", { name: nameOf(slot) || t("Template deleted") })}</p>
                    <div className="program-nudge-actions">
                        {canMoveToToday(slot) && <Button size="sm" variant="soft" onClick={() => void moveProgramWorkout(today.program.id, slot.plannedOn, { to: date }).then(again)}>{t("Move to today")}</Button>}
                        <Button size="sm" variant="ghost" onClick={() => void moveProgramWorkout(today.program.id, slot.plannedOn, { to: null }).then(again)}>{t("Skip it")}</Button>
                        <Button size="sm" variant="ghost" onClick={() => { localStorage.setItem(leftKey(slot.plannedOn), "1"); again(); }}>{t("Leave it")}</Button>
                    </div>
                </div>
            ))}
            {today.slots.length === 0 && <p className="up-next-name">{t("Rest day")}</p>}
            {today.slots.map(slot => {
                const template = today.templates.find(entry => entry.id === slot.templateId);
                return (
                    <div key={slot.plannedOn} className="up-next-head">
                        <div className="up-next-title">
                            <p className="up-next-name">{nameOf(slot) || t("Template deleted")}</p>
                            <p className="up-next-meta">{slot.status === "done" ? t("Done") : slot.status === "partly" ? partlyText(slot) : template ? t("{count} exercises", { count: template.exercises.length }) : t("Pick another in the program")}</p>
                        </div>
                        {template && !isTrained(slot) && (
                            <Button variant="primary" icon={<PlayIcon aria-hidden />}
                                onClick={() => navigate("/logbook", { state: { startTemplateId: template.id } })}>{t("Start")}</Button>
                        )}
                    </div>
                );
            })}
            <p className="program-today-links">
                <MoreLink to="/programs">{t("Week")}</MoreLink>
                <MoreLink to="/logbook">{t("Start another workout")}</MoreLink>
            </p>
        </section>
    );
}

export default ProgramToday;
