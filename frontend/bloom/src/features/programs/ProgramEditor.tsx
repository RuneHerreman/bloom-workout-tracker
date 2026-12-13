import { useState, type FormEvent } from "react";
import Button from "../../components/ui/Button.tsx";
import Card from "../../components/ui/Card.tsx";
import Checkbox from "../../components/ui/Checkbox.tsx";
import Field from "../../components/ui/Field.tsx";
import Input from "../../components/ui/Input.tsx";
import Select from "../../components/ui/Select.tsx";
import type { WorkoutTemplate } from "../templates/api.ts";
import { WEEKDAYS } from "./programMath.ts";
import type { CreateProgramBody, ProgramData, ProgramWeekData } from "./types.ts";

const MAX_WEEKS = 16;
const EMPTY_WEEK: ProgramWeekData = { rirDelta: 0, setDelta: 0, deload: false };
const signed = (v: number) => (v > 0 ? `+${v}` : v < 0 ? `−${-v}` : "Same");
const DELTAS = [-2, -1, 0, 1, 2].map(v => ({ value: String(v), label: signed(v) }));

interface ProgramEditorProps {
    /** The program to change; null for a new one. */
    program: ProgramData | null;
    templates: WorkoutTemplate[];
    onSave: (body: CreateProgramBody) => Promise<void>;
    onCancel: () => void;
}

/** Name, a template or rest per weekday, and what each week changes. */
function ProgramEditor({ program, templates, onSave, onCancel }: ProgramEditorProps) {
    const [name, setName] = useState(program?.name ?? "");
    const [days, setDays] = useState<Record<string, string>>(() => Object.fromEntries(program?.days.map(d => [d.weekday, d.templateId]) ?? []));
    const [weeks, setWeeks] = useState<ProgramWeekData[]>(program?.weeks ?? Array.from({ length: 4 }, () => EMPTY_WEEK));
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const setWeek = (i: number, change: Partial<ProgramWeekData>) => setWeeks(list => list.map((w, j) => (j === i ? { ...w, ...change } : w)));

    async function submit(e: FormEvent) {
        e.preventDefault();
        setBusy(true);
        setError(null);
        try {
            await onSave({
                name: name.trim(), weeks,
                // A template that was deleted leaves its day empty.
                days: WEEKDAYS.flatMap(weekday => templates.some(t => t.id === days[weekday]) ? [{ weekday, templateId: days[weekday]! }] : []),
            });
        } catch (err) {
            setError((err as { error?: string })?.error ?? "Couldn't save the program, try again.");
            setBusy(false);
        }
    }

    return (
        <Card as="section" className="program-editor">
            <form onSubmit={e => void submit(e)}>
                <Field label="Name"><Input value={name} maxLength={100} required onChange={e => setName(e.target.value)} /></Field>
                <div className="program-editor-days">
                    {WEEKDAYS.map(weekday => (
                        <Field key={weekday} label={weekday}>
                            <Select value={templates.some(t => t.id === days[weekday]) ? days[weekday] : ""}
                                options={[{ value: "", label: "Rest" }, ...templates.map(t => ({ value: t.id, label: t.name }))]}
                                onChange={id => setDays(d => ({ ...d, [weekday]: id }))} />
                        </Field>
                    ))}
                </div>
                <Field label="Weeks">
                    <Select value={String(weeks.length)} options={Array.from({ length: MAX_WEEKS }, (_, i) => ({ value: String(i + 1), label: String(i + 1) }))}
                        onChange={v => setWeeks(list => Array.from({ length: Number(v) }, (_, i) => list[i] ?? EMPTY_WEEK))} />
                </Field>
                <ul className="program-editor-weeks">
                    {weeks.map((week, i) => (
                        <li key={i}>
                            <span className="program-editor-week">Week {i + 1}</span>
                            <label>RIR <Select size="sm" value={String(week.rirDelta)} options={DELTAS} onChange={v => setWeek(i, { rirDelta: Number(v) })} /></label>
                            <label>Sets <Select size="sm" value={String(week.setDelta)} options={DELTAS} onChange={v => setWeek(i, { setDelta: Number(v) })} /></label>
                            <Checkbox label="Deload" checked={week.deload} onChange={e => setWeek(i, { deload: e.target.checked })} />
                        </li>
                    ))}
                </ul>
                <p className="program-muted">A lighter week is a coaching convention, not a research result.</p>
                {error && <p className="ui-field-hint error" role="alert">{error}</p>}
                <div className="program-actions">
                    <Button type="submit" variant="primary" busy={busy} disabled={!name.trim()}>Save</Button>
                    <Button variant="ghost" onClick={onCancel}>Cancel</Button>
                </div>
            </form>
        </Card>
    );
}

export default ProgramEditor;
