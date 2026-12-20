import { useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Activity, Check, Dumbbell, Play as PlayIcon } from "../../components/icons/index.tsx";
import Button from "../../components/ui/Button.tsx";
import Card from "../../components/ui/Card.tsx";
import CardHeader from "../../components/ui/CardHeader.tsx";
import Menu, { type MenuAction } from "../../components/ui/Menu.tsx";
import DayPlanSheet from "./DayPlanSheet.tsx";
import type { GetSessionPlanOutput } from "../templates/api.ts";
import { atTime, mondayOf, shiftDate } from "../food/timeline.ts";
import type { LoggedWorkout } from "../logbook/api.ts";
import type { WorkoutTemplate } from "../templates/api.ts";
import { countdown, WEEKDAYS, weekOf, weekSlots, type Slot } from "./programMath.ts";
import type { Session } from "../cardio-sessions/api.ts";
import type { Race } from "../cardio-fuel/api.ts";
import type { ProgramData } from "./types.ts";
import { locale } from "../../i18n/index.ts";
import {t} from "../../i18n/index.ts";

const STATUS = { planned: "", done: t("Done"), missed: t("Missed"), skipped: t("Skipped") } as const;
const dayOfMonth = (date: string) => atTime(date, 12).getDate();
const weekdayOf = (date: string) => atTime(date, 12).toLocaleDateString(locale(), { weekday: "long" });

interface ProgramWeekProps {
    program: ProgramData;
    templates: WorkoutTemplate[];
    /** Cardio sessions the days can hold; empty with Cardio off, which hides those days without deleting them. */
    sessions: Session[];
    /** The race the program is aimed at, when Cardio fuel is on. */
    race: Race | null;
    logs: LoggedWorkout[];
    today: string;
    /** Stop, edit, share: the page's actions for this program. */
    actions: MenuAction[];
    onMove: (plannedOn: string, to: string | null) => void;
    /** Saves a day's plan as a logged workout (today or a day gone by). */
    onLogPlanned: (plan: GetSessionPlanOutput, date: string) => Promise<void>;
}

/** The running program: where you are in the block, today's workout to start, and the week (move or skip a day). */
function ProgramWeek({ program, templates, sessions, race, logs, today, actions, onMove, onLogPlanned }: ProgramWeekProps) {
    // The day whose sets are open, and the element its popover hangs from.
    const [opened, setOpened] = useState<Slot | null>(null);
    const dayButton = useRef<HTMLElement | null>(null);
    const navigate = useNavigate();
    const first = mondayOf(today < program.startDate! ? program.startDate! : today);
    const current = weekOf(program, first);
    // Week 1 of the cycle you're in, so a tile is a week of this run of the block.
    const cycleStart = shiftDate(first, -7 * ((current?.number ?? 1) - 1));
    const [monday, setMonday] = useState(first);
    // A day with Cardio off keeps its session, hidden: the strength part shows as before and a cardio-only day is rest.
    const hasCardio = (slot: Slot) => sessions.some(entry => entry.id === slot.cardioSessionId);
    const shown = (list: Slot[]) => list.filter(s => s.templateId || hasCardio(s));
    const sessionOf = (slot: Slot) => sessions.find(entry => entry.id === slot.cardioSessionId);
    const nameOf = (slot: Slot) => [templates.find(entry => entry.id === slot.templateId)?.name, sessionOf(slot)?.name].filter(Boolean).join(" + ") || undefined;
    /** Long run and fuel rehearsal, as the week view marks them. */
    const marks = (slot: Slot) => [slot.longRun && hasCardio(slot) ? t("Long run") : "", slot.fuelRehearsal && hasCardio(slot) ? t("Fuel rehearsal") : ""].filter(Boolean).join(" · ");

    const week = weekOf(program, monday);
    const slots = shown(weekSlots(program, monday, logs, today));
    const dates = WEEKDAYS.map((name, i) => ({ name, date: shiftDate(monday, i) }));
    const isThisWeek = monday === mondayOf(today);
    const todays = isThisWeek ? slots.filter(s => s.date === today && s.status !== "skipped") : [];
    // The next workout to come, into next week if this one is done.
    const next = slots.find(s => s.date > today && s.status === "planned")
        ?? shown(weekSlots(program, shiftDate(mondayOf(today), 7), logs, today)).find(s => s.status === "planned");
    function moves(slot: Slot): MenuAction[] {
        const to = dates.filter(d => d.date !== slot.date && d.date !== slot.plannedOn && d.date >= program.startDate!)
            .map(d => ({ label: t("Move to {name}", { name: d.name }), onSelect: () => onMove(slot.plannedOn, d.date) }));
        const back = slot.date !== slot.plannedOn || slot.status === "skipped"
            ? [{ label: t("Put back"), onSelect: () => onMove(slot.plannedOn, slot.plannedOn) }] : [];
        return [...back, ...to, ...(slot.status === "skipped" ? [] : [{ label: t("Skip"), onSelect: () => onMove(slot.plannedOn, null) }])];
    }

    const length = program.weeks.length;

    return (
        <Card as="section" className="program-run" aria-label={t("{name}, running", { name: program.name })}>
            <CardHeader title={program.name} action={<Menu label={t("{name} actions", { name: program.name })} actions={actions} />}
                subtitle={current ? [t("Week {week} of {length}", { week: current.number, length }), current.plan.deload ? t("Deload") : "",
                    sessions.length > 0 && current.plan.cardioKm ? t("{km} km planned", { km: current.plan.cardioKm }) : "",
                    race ? countdown(race, today) : ""].filter(Boolean).join(" · ") : t("Starts {value}", { value: atTime(program.startDate!, 12).toLocaleDateString(locale(), { weekday: "long", day: "numeric", month: "short" }) })} />

            {/* The block at a glance: one segment a week, the weeks behind you filled. A segment shows that week's days. */}
            <div className="program-block" role="group" aria-label={t("Weeks of the block")}>
                {program.weeks.map((w, i) => {
                    const at = shiftDate(cycleStart, 7 * i);
                    const label = w.deload ? "Deload" : `W${i + 1}`;
                    const cls = ["program-block-week", at < first && "is-past", at === first && "is-now", w.deload && "is-deload", week?.number === i + 1 && "is-shown"].filter(Boolean).join(" ");
                    return (
                        <button key={i} type="button" className={cls} aria-pressed={week?.number === i + 1} disabled={!weekOf(program, at)}
                            aria-label={[t("Week {week}", { week: i + 1 }), w.deload ? t("deload") : "", at === first ? t("this week") : ""].filter(Boolean).join(", ")} onClick={() => setMonday(at)}>
                            <span className="program-block-bar" aria-hidden />
                            <span className="program-block-label" aria-hidden>{label}</span>
                        </button>
                    );
                })}
            </div>

            {isThisWeek && (
                <div className="program-now">
                    {todays.length === 0 ? (
                        <p className="program-now-rest">
                            <span className="program-now-name">{t("Rest")}</span>
                            {next && <span className="program-muted">{` · ${t("next: {name}, {day}", { name: nameOf(next) ?? t("a workout"), day: weekdayOf(next.date) })}`}</span>}
                        </p>
                    ) : todays.map(slot => {
                        const template = templates.find(entry => entry.id === slot.templateId);
                        const session = sessionOf(slot);
                        return (
                            <div key={slot.plannedOn} className="program-now-workout">
                                <div className="program-now-title">
                                    <p className="program-muted">{[t("Today · {value}", { value: weekdayOf(today) }), marks(slot)].filter(Boolean).join(" · ")}</p>
                                    <p className="program-now-name">{nameOf(slot) ?? t("Template deleted")}</p>
                                    <p className="program-muted">{slot.status === "done" ? t("Done") : template ? t("{count} exercises", { count: template.exercises.length }) : session ? "" : t("Edit the program to pick another")}</p>
                                </div>
                                {session && slot.status !== "done" && (
                                    <Button variant={template ? "soft" : "primary"} icon={<PlayIcon aria-hidden />}
                                        onClick={() => navigate(`/cardio-sessions/${session.id}/guide`)}>{template ? t("Run") : t("Start")}</Button>
                                )}
                                {template && slot.status !== "done" && (
                                    <Button variant="primary" icon={<PlayIcon aria-hidden />}
                                        onClick={() => navigate("/logbook", { state: { startTemplateId: template.id } })}>{t("Start")}</Button>
                                )}
                                {slot.status === "done" && <Check className="program-done-icon" aria-label={t("Done")} />}
                            </div>
                        );
                    })}
                </div>
            )}

            {/* The week as seven days: a ring for a workout (filled when done), a dot for rest. Tap a workout to move or skip it. */}
            <ul className="program-days" aria-label={week ? t("Week {number}", { number: week.number }) : t("This week")}>
                {dates.map(({ name, date }) => {
                    const slot = slots.find(s => s.date === date);
                    const workout = slot && nameOf(slot);
                    // Every circle says something: done ✓, missed !, today ▶ (its sets are a tap away), planned a dumbbell.
                    const isToday = slot?.status === "planned" && date === today;
                    const mark = (
                        <span className={`program-day-mark is-${slot?.status ?? "rest"}${isToday ? " is-today" : ""}`}>
                            {slot?.status === "done" ? <Check size={16} aria-hidden />
                                : slot?.status === "missed" ? <span aria-hidden>!</span>
                                : isToday ? <PlayIcon size={14} aria-hidden />
                                : slot?.status === "planned" ? (slot.templateId ? <Dumbbell size={15} aria-hidden /> : <Activity size={15} aria-hidden />) : null}
                        </span>
                    );
                    const body = (
                        <>
                            {mark}
                            <span className="program-day-name">{slot ? workout ?? t("Deleted") : t("Rest")}</span>
                            {slot && marks(slot) && <span className="program-day-marks">{marks(slot)}</span>}
                            {slot && slot.status !== "planned" && <span className="sr-only">{STATUS[slot.status]}</span>}
                        </>
                    );
                    return (
                        <li key={date} className={date === today ? "is-today" : undefined}>
                            <span className="program-day-label">{name.slice(0, 3)} <small>{dayOfMonth(date)}</small></span>
                            {slot && slot.status !== "done" && (!workout || !slot.templateId)
                                ? <Menu label={t("Move or skip {name}'s {workout}", { name, workout: t("workout") })} actions={[...(sessionOf(slot) ? [{ label: t("Open the run guide"), onSelect: () => navigate(`/cardio-sessions/${slot.cardioSessionId}/guide`) }] : []), ...moves(slot)]} trigger={<span className="program-day-btn">{body}</span>} />
                                : slot && slot.status !== "done"
                                ? (
                                    <button type="button" className="program-day-btn" aria-haspopup="dialog" aria-expanded={opened?.plannedOn === slot.plannedOn}
                                        aria-label={t("{name}: {workout}, the sets", { name, workout: workout ?? t("workout") })}
                                        onClick={e => { dayButton.current = e.currentTarget; setOpened(slot); }}>{body}</button>
                                )
                                : <span className="program-day-btn">{body}</span>}
                        </li>
                    );
                })}
            </ul>
            {opened && (() => {
                const template = templates.find(entry => entry.id === opened.templateId);
                const name = WEEKDAYS[(atTime(opened.date, 12).getDay() + 6) % 7];
                const close = () => { setOpened(null); dayButton.current?.focus(); };
                if (!template) return null;
                return (
                    <DayPlanSheet templateId={template.id} name={template.name} date={opened.date} moves={moves(opened)}
                        subtitle={[name, week ? t("Week {week}", { week: week.number }) : "", week?.plan.deload ? t("Deload") : ""].filter(Boolean).join(" · ")}
                        onStart={opened.status === "done" ? null : () => navigate("/logbook", { state: { startTemplateId: template.id } })}
                        onLogPlanned={opened.date <= today && opened.status !== "done" ? async plan => { await onLogPlanned(plan, opened.date); close(); } : null}
                        onClose={close} />
                );
            })()}
        </Card>
    );
}

export default ProgramWeek;
