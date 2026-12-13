import { useCallback, useEffect, useRef, useState } from "react";
import { CalendarRange, Pencil, Play, Square, Trash2 } from "lucide-react";
import Button from "../../components/ui/Button.tsx";
import Card from "../../components/ui/Card.tsx";
import EmptyState from "../../components/ui/EmptyState.tsx";
import Menu from "../../components/ui/Menu.tsx";
import HeaderAddButton from "../../components/general/HeaderAddButton.tsx";
import HeaderComponent from "../../components/general/HeaderComponent.tsx";
import ModuleOffPage from "../../components/general/ModuleOffPage.tsx";
import { useFeature } from "../../context/PreferencesContext.tsx";
import { localToday } from "../body/api.ts";
import { getLogs, type LoggedWorkout } from "../logbook/api.ts";
import { getTemplates, type WorkoutTemplate } from "../templates/api.ts";
import { deleteProgram, getPrograms, moveProgramWorkout, saveProgram, setProgramStart } from "./api.ts";
import ProgramEditor from "./ProgramEditor.tsx";
import ProgramWeek from "./ProgramWeek.tsx";
import StartProgramDialog from "./StartProgramDialog.tsx";
import { activeProgram } from "./programMath.ts";
import type { CreateProgramBody, ProgramData } from "./types.ts";
import "./programs.css";

interface Loaded { programs: ProgramData[]; templates: WorkoutTemplate[]; logs: LoggedWorkout[] }

function ProgramsContent() {
    const today = localToday();
    const [data, setData] = useState<Loaded | null>(null);
    const [error, setError] = useState<string | null>(null);
    /** The program being edited; "new" for a new one. */
    const [editing, setEditing] = useState<ProgramData | "new" | null>(null);
    const [starting, setStarting] = useState<ProgramData | null>(null);
    const list = useRef<HTMLDivElement>(null);

    const load = useCallback(() => Promise.all([getPrograms(), getTemplates(), getLogs()])
        .then(([programs, templates, logs]) => setData({ programs, templates, logs }))
        .catch(() => setError("Couldn't load your programs.")), []);
    useEffect(() => { void load(); }, [load]);

    /** A change, then the server's answer: starting one program stops another, so reload all. */
    async function change(action: () => Promise<unknown>) {
        setError(null);
        try {
            await action();
            await load();
        } catch (err) {
            setError((err as { error?: string })?.error ?? "That didn't work, try again.");
        }
    }

    async function save(body: CreateProgramBody) {
        await saveProgram(editing === "new" || !editing ? null : editing.id, body);
        await load();
        setEditing(null);
    }

    const running = data && activeProgram(data.programs);

    return (
        <div className="insights-page tool-page programs-page">
            <HeaderComponent title="Programs" action={<HeaderAddButton label="New program" onClick={() => setEditing("new")} disabled={!data || !!editing} />} />
            <div className="programs-body" ref={list}>
                {error && <p className="ui-field-hint error" role="alert">{error}</p>}
                {!data && !error && <p className="program-muted">Loading…</p>}
                {data && editing && (
                    <ProgramEditor program={editing === "new" ? null : editing} templates={data.templates} onSave={save} onCancel={() => setEditing(null)} />
                )}
                {data && !editing && running && (
                    <ProgramWeek key={`${running.id}-${running.startDate}`} program={running} templates={data.templates} logs={data.logs} today={today}
                        onMove={(plannedOn, to) => void change(() => moveProgramWorkout(running.id, plannedOn, { to }))} />
                )}
                {data && !editing && data.programs.length === 0 && (
                    <EmptyState variant="block" icon={<CalendarRange size={20} />} action={<Button onClick={() => setEditing("new")}>New program</Button>}>
                        Plan your templates over the week.
                    </EmptyState>
                )}
                {data && !editing && data.programs.map(p => (
                    <Card as="section" key={p.id} className="program-card">
                        <div>
                            <h2 className="program-title">{p.name}</h2>
                            <p className="program-muted">
                                {`${p.weeks.length} ${p.weeks.length === 1 ? "week" : "weeks"} · ${p.days.length} ${p.days.length === 1 ? "day" : "days"} a week${p.startDate ? " · Running" : ""}`}
                            </p>
                        </div>
                        <Menu label={`${p.name} actions`} actions={[
                            p.startDate
                                ? { label: "Stop", icon: <Square size={16} />, onSelect: () => void change(() => setProgramStart(p.id, { startDate: null, repeats: false })) }
                                : { label: "Start", icon: <Play size={16} />, onSelect: () => setStarting(p) },
                            { label: "Edit", icon: <Pencil size={16} />, onSelect: () => setEditing(p) },
                            { label: "Delete", icon: <Trash2 size={16} />, danger: true, onSelect: () => { if (window.confirm(`Delete “${p.name}”? Your templates and workouts stay.`)) void change(() => deleteProgram(p.id)); } },
                        ]} />
                    </Card>
                ))}
            </div>
            {starting && (
                <StartProgramDialog name={starting.name} today={today} anchor={list} onClose={() => setStarting(null)}
                    onStart={(startDate, repeats) => { const id = starting.id; setStarting(null); void change(() => setProgramStart(id, { startDate, repeats })); }} />
            )}
        </div>
    );
}

export default function ProgramsPage() {
    return useFeature("programs") ? <ProgramsContent /> : <ModuleOffPage title="Programs" />;
}
