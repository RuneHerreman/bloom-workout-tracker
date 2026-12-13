import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Check, PlayIcon } from "lucide-react";
import Button from "../../components/ui/Button.tsx";
import Card from "../../components/ui/Card.tsx";
import Menu, { type MenuAction } from "../../components/ui/Menu.tsx";
import Stepper from "../../components/ui/Stepper.tsx";
import { mondayOf, shiftDate, atTime } from "../food/timeline.ts";
import type { LoggedWorkout } from "../logbook/api.ts";
import type { WorkoutTemplate } from "../templates/api.ts";
import { WEEKDAYS, weekOf, weekSlots, type Slot } from "./programMath.ts";
import type { ProgramData } from "./types.ts";

const STATUS = { planned: "Planned", done: "Done", missed: "Missed", skipped: "Skipped" } as const;
const shortDate = (date: string) => atTime(date, 12).toLocaleDateString("en-GB", { day: "numeric", month: "short" });

interface ProgramWeekProps {
    program: ProgramData;
    templates: WorkoutTemplate[];
    logs: LoggedWorkout[];
    today: string;
    onMove: (plannedOn: string, to: string | null) => void;
}

/** One week of the running program: what's planned, done and missed. A workout can move within its week or be skipped. */
function ProgramWeek({ program, templates, logs, today, onMove }: ProgramWeekProps) {
    const navigate = useNavigate();
    const [monday, setMonday] = useState(() => mondayOf(today < program.startDate! ? program.startDate! : today));
    const week = weekOf(program, monday);
    const slots = weekSlots(program, monday, logs, today);
    const dates = WEEKDAYS.map((name, i) => ({ name, date: shiftDate(monday, i) }));

    function actions(slot: Slot): MenuAction[] {
        const moves = dates.filter(d => d.date !== slot.date && d.date !== slot.plannedOn && d.date >= program.startDate!)
            .map(d => ({ label: `Move to ${d.name}`, onSelect: () => onMove(slot.plannedOn, d.date) }));
        const back = slot.date !== slot.plannedOn || slot.status === "skipped"
            ? [{ label: "Put back", onSelect: () => onMove(slot.plannedOn, slot.plannedOn) }] : [];
        return [...back, ...moves, ...(slot.status === "skipped" ? [] : [{ label: "Skip", onSelect: () => onMove(slot.plannedOn, null) }])];
    }

    return (
        <Card as="section" className="program-week" aria-label="Program week">
            <h2 className="program-title">{program.name}</h2>
            <Stepper unit="week" value={week ? `Week ${week.number} of ${program.weeks.length}${week.plan.deload ? " · Deload" : ""}` : shortDate(monday)}
                onPrev={() => setMonday(m => shiftDate(m, -7))} onNext={() => setMonday(m => shiftDate(m, 7))}
                prevDisabled={monday <= mondayOf(program.startDate!)} nextDisabled={!weekOf(program, shiftDate(monday, 7))} />
            <ul className="program-days">
                {dates.map(({ name, date }) => {
                    const planned = slots.filter(s => s.date === date);
                    return (
                        <li key={date} className={date === today ? "is-today" : undefined}>
                            <span className="program-day-name">{name.slice(0, 3)}<small>{shortDate(date)}</small></span>
                            <div className="program-day-slots">
                                {planned.length === 0 && <span className="program-muted">Rest</span>}
                                {planned.map(slot => {
                                    const template = templates.find(t => t.id === slot.templateId);
                                    return (
                                        <div key={slot.plannedOn} className="program-slot">
                                            <span className="program-slot-name">
                                                {template?.name ?? <span className="program-muted">Template deleted: edit the program</span>}
                                                <span className={`program-status is-${slot.status}`}>
                                                    {slot.status === "done" && <Check size={13} aria-hidden />}{STATUS[slot.status]}
                                                </span>
                                            </span>
                                            {template && date === today && slot.status === "planned" && (
                                                <Button size="sm" variant="primary" iconOnly label={`Start ${template.name}`} icon={<PlayIcon aria-hidden />}
                                                    onClick={() => navigate("/logbook", { state: { startTemplateId: template.id } })} />
                                            )}
                                            {slot.status !== "done" && <Menu label={`Change ${name}'s workout`} actions={actions(slot)} />}
                                        </div>
                                    );
                                })}
                            </div>
                        </li>
                    );
                })}
            </ul>
        </Card>
    );
}

export default ProgramWeek;
