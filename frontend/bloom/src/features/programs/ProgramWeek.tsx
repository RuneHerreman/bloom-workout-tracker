import { useRef, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import MoreLink from "../../components/ui/MoreLink.tsx";
import { Activity, Check, Dumbbell, Play as PlayIcon } from "../../components/icons/index.tsx";
import Button from "../../components/ui/Button.tsx";
import Card from "../../components/ui/Card.tsx";
import CardHeader from "../../components/ui/CardHeader.tsx";
import Menu, { type MenuAction } from "../../components/ui/Menu.tsx";
import DayPlanSheet from "./DayPlanSheet.tsx";
import type { GetSessionPlanOutput } from "../templates/api.ts";
import { atTime, isoDate, mondayOf, shiftDate } from "../food/timeline.ts";
import { isWorkout, type LoggedWorkout } from "../logbook/api.ts";
import type { WorkoutTemplate } from "../templates/api.ts";
import { blockMondays, countdown, isTrained, partlyText, WEEKDAYS, weekOf, weekSlots, type Slot } from "./programMath.ts";
import type { SessionPlans } from "./sessionMatch.ts";
import type { Race } from "../cardio-fuel/api.ts";
import type { ProgramData } from "./types.ts";
import { locale, t, tn } from "../../i18n/index.ts";

const STATUS = { planned: "", done: t("Done"), partly: t("Partly done"), missed: t("Missed"), skipped: t("Skipped") } as const;
const dayOfMonth = (date: string) => atTime(date, 12).getDate();
const weekdayOf = (date: string) => atTime(date, 12).toLocaleDateString(locale(), { weekday: "long" });

interface ProgramWeekProps {
    program: ProgramData;
    templates: WorkoutTemplate[];
    /** The Cardio module: off hides the km target and the long run and fuel rehearsal marks. */
    cardio: boolean;
    /** The race the program is aimed at, when Cardio fuel is on. */
    race: Race | null;
    logs: LoggedWorkout[];
    /** What each day asks for, to hold the logs against. */
    plans: SessionPlans;
    today: string;
    /** Stop, edit, share: the page's actions for this program. */
    actions: MenuAction[];
    /** What Bloom proposes about this plan. */
    proposals?: ReactNode;
    onMove: (plannedOn: string, to: string | null) => void;
    /** Which logged workout did a planned one; null = none of them. */
    onLink: (plannedOn: string, workoutId: string | null) => void;
    /** Saves a day's plan as a logged workout (today or a day gone by). */
    onLogPlanned: (plan: GetSessionPlanOutput, date: string) => Promise<void>;
}

/** The running program: where you are in the block, today's workout to start, and the week (move or skip a day). */
function ProgramWeek({ program, templates, cardio, race, logs, plans, today, actions, proposals, onMove, onLink, onLogPlanned }: ProgramWeekProps) {
    // The day whose sets are open, and the element its popover hangs from.
    const [opened, setOpened] = useState<Slot | null>(null);
    const dayButton = useRef<HTMLElement | null>(null);
    const navigate = useNavigate();
    const templateOf = (slot: Slot) => templates.find(entry => entry.id === slot.templateId);
    const first = mondayOf(today < program.startDate! ? program.startDate! : today);
    const current = weekOf(program, first);
    const mondays = blockMondays(program, first);
    const [monday, setMonday] = useState(first);
    const nameOf = (slot: Slot) => templateOf(slot)?.name;
    /** Long run and fuel rehearsal, as the week view marks them. */
    const marks = (slot: Slot) => cardio ? [slot.longRun && ![t("Long run"), t("Long ride")].includes(templateOf(slot)?.name ?? "") ? t("Long run") : "", slot.fuelRehearsal ? t("Fuel") : ""].filter(Boolean).join(" · ") : "";
    const cardioOnly = (slot: Slot) => !!templateOf(slot)?.exercises.every(e => e.sets.every(s => s.type === "Cardio"));

    const week = weekOf(program, monday);
    const slots = weekSlots(program, monday, logs, today, plans);
    const dates = WEEKDAYS.map((name, i) => ({ name, date: shiftDate(monday, i) }));
    const isThisWeek = monday === mondayOf(today);
    const todays = isThisWeek ? slots.filter(s => s.date === today && s.status !== "skipped") : [];
    // The next workout to come, into next week if this one is done.
    const next = slots.find(s => s.date > today && s.status === "planned")
        ?? weekSlots(program, shiftDate(mondayOf(today), 7), logs, today, plans).find(s => s.status === "planned");
    // The week's workouts that did none of the planned ones: any of them can be linked to one by hand.
    const taken = new Set(slots.map(s => s.workoutId));
    const loose = logs.filter(l => isWorkout(l) && !taken.has(l.id)).map(l => ({ id: l.id, name: l.name, date: isoDate(new Date(l.loggedAt)) }))
        .filter(l => mondayOf(l.date) === monday);
    const links = (slot: Slot): MenuAction[] => loose.map(l => ({
        label: t("Done as {name}, {day}", { name: l.name, day: weekdayOf(l.date) }), onSelect: () => { setOpened(null); onLink(slot.plannedOn, l.id); },
    }));
    /** What a trained day offers: its workout, and putting right a match that's wrong. */
    const trainedActions = (slot: Slot): MenuAction[] => slot.workoutId ? [
        { label: t("Open workout"), onSelect: () => navigate(`/logbook/${slot.workoutId}`) },
        ...links(slot),
        { label: t("Not this workout"), onSelect: () => onLink(slot.plannedOn, null) },
    ] : [];
    function moves(slot: Slot): MenuAction[] {
        const to = dates.filter(d => d.date !== slot.date && d.date !== slot.plannedOn && d.date >= program.startDate!)
            .map(d => ({ label: t("Move to {name}", { name: d.name }), onSelect: () => onMove(slot.plannedOn, d.date) }));
        const back = slot.date !== slot.plannedOn || slot.status === "skipped"
            ? [{ label: t("Put back"), onSelect: () => onMove(slot.plannedOn, slot.plannedOn) }] : [];
        return [...links(slot), ...back, ...to, ...(slot.status === "skipped" ? [] : [{ label: t("Skip"), onSelect: () => onMove(slot.plannedOn, null) }])];
    }

    const length = program.weeks.length;

    return (
        <Card as="section" className="program-run" aria-label={t("{name}, running", { name: program.name })}>
            <CardHeader title={program.name} action={<>{race && <MoreLink to={`/races/${race.id}`}>{t("Race")}</MoreLink>}<Menu label={t("{name} actions", { name: program.name })} actions={actions} /></>}
                subtitle={current ? [t("Week {week}/{length}", { week: current.number, length }), current.plan.deload ? t("Deload") : "",
                    cardio && current.plan.cardioKm ? t("{km} km planned", { km: current.plan.cardioKm }) : "",
                    race ? countdown(race, today) : ""].filter(Boolean).join(" · ") : t("Starts {value}", { value: atTime(program.startDate!, 12).toLocaleDateString(locale(), { weekday: "long", day: "numeric", month: "short" }) })} />

            {proposals}

            {/* The block at a glance: one segment a week, the weeks behind you filled. A segment shows that week's days. */}
            <div className={`program-block${length > 12 ? " is-long" : ""}`} role="group" aria-label={t("Weeks of the block")}>
                {program.weeks.map((w, i) => {
                    const at = mondays[i]!;
                    const label = w.deload ? "Deload" : `W${i + 1}`;
                    const cls = ["program-block-week", at < first && "is-past", at === first && "is-now", w.deload && "is-deload", week?.number === i + 1 && "is-shown"].filter(Boolean).join(" ");
                    return (
                        <button key={i} type="button" className={cls} aria-pressed={week?.number === i + 1} disabled={!weekOf(program, at)}
                            aria-label={[label, t("Week {week}", { week: i + 1 }), at === first ? t("this week") : ""].filter(Boolean).join(", ")} onClick={() => setMonday(at)}>
                            <span className="program-block-bar" aria-hidden />
                            <span className="program-block-label" aria-hidden><span className="program-block-word">{label}</span><span className="program-block-number">{i + 1}</span></span>
                        </button>
                    );
                })}
            </div>

            {isThisWeek && (
                <div className="ui-panel program-now">
                    {todays.length === 0 ? (
                        <p className="program-now-rest">
                            <span className="program-now-name">{t("Rest")}</span>
                            {next && <span className="program-muted">{` · ${t("next: {name}, {day}", { name: nameOf(next) ?? t("a workout"), day: weekdayOf(next.date) })}`}</span>}
                        </p>
                    ) : todays.map(slot => {
                        const template = templateOf(slot);
                        return (
                            <div key={slot.plannedOn} className="program-now-workout">
                                <div className="program-now-title">
                                    <p className="program-muted">{[t("Today · {value}", { value: weekdayOf(today) }), marks(slot)].filter(Boolean).join(" · ")}</p>
                                    <p className="program-now-name">{nameOf(slot) ?? t("Template deleted")}</p>
                                    <p className="program-muted">{slot.status === "done" ? t("Done") : slot.status === "partly" ? partlyText(slot) : template ? slot.km ? `${slot.km} km` : tn(template.exercises.length, "{count} exercise", "{count} exercises") : t("Edit the program to pick another")}</p>
                                </div>
                                {template && !isTrained(slot) && (
                                    <Button variant="primary" icon={<PlayIcon aria-hidden />}
                                        onClick={() => navigate("/logbook", { state: { startTemplateId: template.id } })}>{t("Start")}</Button>
                                )}
                                {isTrained(slot) && <Check className="program-done-icon" aria-label={STATUS[slot.status]} />}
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
                            {slot && isTrained(slot) ? <Check size={16} aria-hidden />
                                : slot?.status === "missed" ? <span aria-hidden>!</span>
                                : isToday ? <PlayIcon size={14} aria-hidden />
                                : slot?.status === "planned" ? (cardioOnly(slot) ? <Activity size={15} aria-hidden /> : <Dumbbell size={15} aria-hidden />) : null}
                        </span>
                    );
                    const km = slot?.km && slot.status !== "partly" ? `${slot.km} km` : "";
                    // What's read on a day is in its button's name too.
                    const spoken = slot && [workout ?? t("Template deleted"), km, marks(slot), slot.status === "partly" ? partlyText(slot) : ""].filter(Boolean).join(" ");
                    const body = (
                        <>
                            {mark}
                            <span className="program-day-name">{slot ? workout ?? t("Deleted") : t("Rest")}</span>
                            {km && <>{" "}<span className="program-day-marks program-day-km">{km}</span></>}
                            {slot && marks(slot) && <>{" "}<span className="program-day-marks">{marks(slot)}</span></>}
                            {slot?.status === "partly" && <>{" "}<span className="program-day-marks">{partlyText(slot)}</span></>}
                            {slot && slot.status !== "planned" && slot.status !== "partly" && <span className="sr-only">{STATUS[slot.status]}</span>}
                        </>
                    );
                    return (
                        <li key={date} className={date === today ? "is-today" : undefined}>
                            <span className="program-day-label">{name.slice(0, 3)} <small>{dayOfMonth(date)}</small></span>
                            {slot && isTrained(slot) && slot.workoutId
                                ? <Menu label={spoken!} actions={trainedActions(slot)} trigger={<span className="program-day-btn">{body}</span>} />
                                : slot && !isTrained(slot) && !workout
                                ? <Menu label={t("Move or skip {name}'s {workout}", { name, workout: t("workout") })} actions={moves(slot)} trigger={<span className="program-day-btn">{body}</span>} />
                                : slot && !isTrained(slot)
                                ? (
                                    <button type="button" className="program-day-btn" aria-haspopup="dialog" aria-expanded={opened?.plannedOn === slot.plannedOn}
                                        aria-label={t("{name}: {workout}, the sets", { name, workout: spoken! })}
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
                        onStart={isTrained(opened) ? null : () => navigate("/logbook", { state: { startTemplateId: template.id } })}
                        onLogPlanned={opened.date <= today && !isTrained(opened) ? async plan => { await onLogPlanned(plan, opened.date); close(); } : null}
                        onClose={close} />
                );
            })()}
        </Card>
    );
}

export default ProgramWeek;
