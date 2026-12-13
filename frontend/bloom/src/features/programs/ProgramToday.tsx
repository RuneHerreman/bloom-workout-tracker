import { useEffect, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { PlayIcon } from "lucide-react";
import Button from "../../components/ui/Button.tsx";
import MoreLink from "../../components/ui/MoreLink.tsx";
import { useFeature } from "../../context/PreferencesContext.tsx";
import { localToday } from "../body/api.ts";
import { getLogs } from "../logbook/api.ts";
import { getTemplates, type WorkoutTemplate } from "../templates/api.ts";
import { getPrograms } from "./api.ts";
import { activeProgram, weekOf, weekSlots, type Slot } from "./programMath.ts";
import type { ProgramData } from "./types.ts";
import "./programs.css";

interface Today { program: ProgramData; week: number; deload: boolean; slots: Slot[]; templates: WorkoutTemplate[] }

/** The Today card's workout while a program runs (#156); without one, `children` ("Up next") as before. */
function ProgramToday({ children }: { children: ReactNode }) {
    const on = useFeature("programs");
    const navigate = useNavigate();
    const [today, setToday] = useState<Today | null>(null);

    useEffect(() => {
        if (!on) return;
        let live = true;
        Promise.all([getPrograms(), getTemplates(), getLogs()]).then(([programs, templates, logs]) => {
            const program = activeProgram(programs), date = localToday();
            const week = program && weekOf(program, date);
            if (!live || !program || !week) return;
            setToday({
                program, templates, week: week.number, deload: week.plan.deload,
                slots: weekSlots(program, date, logs, date).filter(s => s.date === date && s.status !== "skipped"),
            });
        }).catch(() => {});
        return () => { live = false; };
    }, [on]);

    if (!on || !today) return children;
    const length = today.program.weeks.length;
    return (
        <section className="up-next program-today" aria-label="Today's program">
            <p className="up-next-label">{`Week ${today.week} of ${length}${today.deload ? " · Deload" : ""}`}</p>
            {today.slots.length === 0 && <p className="up-next-name">Rest day</p>}
            {today.slots.map(slot => {
                const template = today.templates.find(t => t.id === slot.templateId);
                return (
                    <div key={slot.plannedOn} className="up-next-head">
                        <div className="up-next-title">
                            <p className="up-next-name">{template?.name ?? "Template deleted"}</p>
                            <p className="up-next-meta">{slot.status === "done" ? "Done" : template ? `${template.exercises.length} exercises` : "Pick another in the program"}</p>
                        </div>
                        {template && slot.status !== "done" && (
                            <Button variant="primary" icon={<PlayIcon aria-hidden />}
                                onClick={() => navigate("/logbook", { state: { startTemplateId: template.id } })}>Start</Button>
                        )}
                    </div>
                );
            })}
            <p className="program-today-links">
                <MoreLink to="/programs">Week</MoreLink>
                <MoreLink to="/logbook">Start another workout</MoreLink>
            </p>
        </section>
    );
}

export default ProgramToday;
