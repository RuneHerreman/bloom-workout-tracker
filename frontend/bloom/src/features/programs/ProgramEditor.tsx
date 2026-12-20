import { useState, type FormEvent } from "react";
import { Minus, Plus } from "../../components/icons/index.tsx";
import Button from "../../components/ui/Button.tsx";
import Card from "../../components/ui/Card.tsx";
import Chip from "../../components/ui/Chip.tsx";
import Field from "../../components/ui/Field.tsx";
import FilterMenu from "../../components/ui/FilterMenu.tsx";
import Input from "../../components/ui/Input.tsx";
import Select from "../../components/ui/Select.tsx";
import Switch from "../../components/ui/Switch.tsx";
import InfoHint from "../../components/general/InfoHint.tsx";
import type { WorkoutTemplate } from "../templates/api.ts";
import { PRESETS, RACE_PRESETS } from "./presets.ts";
import { cardioGrowthIssue, WEEKDAYS } from "./programMath.ts";
import type { CreateProgramBody, ProgramData, ProgramDayData, ProgramWeekData } from "./types.ts";
import type { Session } from "../cardio-sessions/api.ts";
import { useFeature } from "../../context/PreferencesContext.tsx";
import {t} from "../../i18n/index.ts";
import { weekdayName } from "../../i18n/index.ts";

const MAX_WEEKS = 16;
const MAX_DELTA = 5;
const MAX_RIR = 5;
const REST = "rest";
const signed = (v: number) => (v > 0 ? `+${v}` : v < 0 ? `−${-v}` : "±0");
const DELTAS = Array.from({ length: MAX_DELTA * 2 + 1 }, (_, i) => i - MAX_DELTA).map(v => ({ value: String(v), label: signed(v) }));
const RIRS = [{ value: "", label: t("Template's") }, ...Array.from({ length: MAX_RIR + 1 }, (_, v) => ({ value: String(v), label: String(v) }))];

interface ProgramEditorProps {
    /** The program to change; null for a new one. */
    program: ProgramData | null;
    templates: WorkoutTemplate[];
    /** The user's cardio sessions a day can hold (#352). */
    sessions: Session[];
    onSave: (body: CreateProgramBody) => Promise<void>;
    onCancel: () => void;
}

/**
 * A block of weeks as a table (from a preset, then tweaked: the progression reads down a column) and the week it
 * repeats as seven day tiles, each a template or rest.
 */
function ProgramEditor({ program, templates, sessions, onSave, onCancel }: ProgramEditorProps) {
    const cardio = useFeature("cardio");
    const [name, setName] = useState(program?.name ?? "");
    const [days, setDays] = useState<Record<string, ProgramDayData>>(() => Object.fromEntries(program?.days.map(d => [d.weekday, d]) ?? []));
    const dayOf = (weekday: string): ProgramDayData => days[weekday] ?? { weekday, templateId: null, cardioSessionId: null, longRun: false, fuelRehearsal: false };
    const changeDay = (weekday: string, patch: Partial<ProgramDayData>) => setDays(d => ({ ...d, [weekday]: { ...dayOf(weekday), ...patch } }));
    const [preset, setPreset] = useState(program ? null : PRESETS[0]!.id);
    const [weeks, setWeeks] = useState<ProgramWeekData[]>(() => program?.weeks ?? PRESETS[0]!.weeks);
    const issue = cardio ? cardioGrowthIssue(weeks) : null;
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const change = (at: number, patch: Partial<ProgramWeekData>) => {
        setPreset(null);
        setWeeks(list => list.map((w, j) => (j === at ? { ...w, ...patch } : w)));
    };

    function pick(id: string) {
        setPreset(id);
        setWeeks([...PRESETS, ...RACE_PRESETS].find(p => p.id === id)!.weeks);
    }

    // A new week goes before a closing deload, as a copy of the last training week.
    function addWeek() {
        setPreset(null);
        setWeeks(list => {
            const last = list[list.length - 1]!;
            if (!last.deload) return [...list, last];
            const training = [...list].reverse().find(w => !w.deload) ?? { ...last, deload: false };
            return [...list.slice(0, -1), training, last];
        });
    }

    function removeWeek() {
        setPreset(null);
        setWeeks(list => list.slice(0, -1));
    }

    async function submit(e: FormEvent) {
        e.preventDefault();
        setBusy(true);
        setError(null);
        try {
            await onSave({
                name: name.trim(), weeks,
                // A template or session that was deleted leaves its part of the day empty; a day with neither is rest.
                days: WEEKDAYS.flatMap(weekday => {
                    const d = dayOf(weekday);
                    const templateId = templates.some(entry => entry.id === d.templateId) ? d.templateId : null;
                    const cardioSessionId = sessions.some(entry => entry.id === d.cardioSessionId) ? d.cardioSessionId : null;
                    return templateId || cardioSessionId ? [{ weekday, templateId, cardioSessionId, longRun: !!cardioSessionId && d.longRun, fuelRehearsal: !!cardioSessionId && d.fuelRehearsal }] : [];
                }),
            });
        } catch (err) {
            setError((err as { error?: string })?.error ?? t("Couldn't save the program, try again."));
            setBusy(false);
        }
    }

    const templateOn = (weekday: string) => templates.find(entry => entry.id === dayOf(weekday).templateId);
    const sessionOn = (weekday: string) => cardio ? sessions.find(entry => entry.id === dayOf(weekday).cardioSessionId) : undefined;
    const trainingDays = WEEKDAYS.filter(w => templateOn(w) || sessionOn(w)).length;
    const dayOptions = [{ value: REST, label: t("Rest") }, ...templates.map(entry => ({ value: entry.id, label: entry.name }))];
    const sessionOptions = [{ value: REST, label: t("No cardio") }, ...sessions.filter(entry => entry.date === null).map(entry => ({ value: entry.id, label: entry.name }))];

    return (
        <Card as="section" className="program-editor" aria-label={program ? t("Edit {name}", { name: program.name }) : t("New program")}>
            <form onSubmit={e => void submit(e)}>
                <Field label={t("Name")}><Input value={name} maxLength={100} required placeholder={t("Spring strength block")} onChange={e => setName(e.target.value)} /></Field>

                <section className="program-editor-section" aria-labelledby="program-weeks">
                    <div className="program-editor-head">
                        <h3 id="program-weeks" className="program-editor-heading">{t("Weeks")}</h3>
                        <div className="program-presets" role="group" aria-label={t("Start from")}>
                            {[...PRESETS, ...(cardio ? RACE_PRESETS : [])].map(p => <Chip key={p.id} selected={preset === p.id} onClick={() => pick(p.id)}>{p.label}</Chip>)}
                        </div>
                    </div>
                    <div className="program-weeks-scroll">
                        <table className="program-weeks">
                            <thead>
                                <tr>
                                    <th scope="col"><span className="sr-only">{t("Week")}</span></th>
                                    <th scope="col">{t("RIR")}</th>
                                    <th scope="col">{t("Reps")}</th>
                                    <th scope="col">{t("Sets")}</th>
                                    {cardio && <th scope="col">{t("Cardio km")}</th>}
                                    <th scope="col">
                                        <span className="program-weeks-deload">{t("Deload")}{" "}<InfoHint title={t("Deload")}>{t("A lighter week: 40% fewer sets. Reps and sets always move from each template's own. Deloads are a coaching convention, not a research result.")}</InfoHint></span>
                                    </th>
                                </tr>
                            </thead>
                            <tbody>
                                {weeks.map((w, i) => (
                                    <tr key={i} className={w.deload ? "is-deload" : undefined}>
                                        <th scope="row"><span className="program-weeks-word">{t("Week")}{" "}</span><span className="program-weeks-short" aria-hidden>W</span>{i + 1}</th>
                                        <td><Select size="sm" quiet aria-label={t("Week {value} RIR", { value: i + 1 })} value={w.rir == null ? "" : String(w.rir)} options={RIRS}
                                            onChange={v => change(i, { rir: v === "" ? null : Number(v) })} /></td>
                                        <td><Select size="sm" quiet aria-label={t("Week {value} reps", { value: i + 1 })} value={String(w.repsDelta)} options={DELTAS}
                                            onChange={v => change(i, { repsDelta: Number(v) })} /></td>
                                        <td><Select size="sm" quiet aria-label={t("Week {value} sets", { value: i + 1 })} value={String(w.setDelta)} options={DELTAS}
                                            onChange={v => change(i, { setDelta: Number(v) })} /></td>
                                        {cardio && <td><Input className="program-km" type="number" inputMode="decimal" min={0} max={500} step={0.5} aria-label={t("Week {value} cardio km", { value: i + 1 })}
                                            value={w.cardioKm ?? ""} onChange={e => change(i, { cardioKm: e.target.value === "" ? null : Number(e.target.value) })} /></td>}
                                        <td><Switch label={t("Week {value} deload", { value: i + 1 })} checked={w.deload} onChange={deload => change(i, { deload })} /></td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                    {issue && (
                        <p className="ui-field-hint error" role="alert">
                            {t("Week {week} adds more than 10% cardio over the last week that wasn't a recovery week. The most is {max} km.", issue)}{" "}
                            <Button size="sm" variant="ghost" onClick={() => change(issue.week - 1, { cardioKm: issue.max })}>{t("Use {max} km", issue)}</Button>
                        </p>
                    )}
                    {/* The block grows or shrinks at its end: a deload stays the last week when you add one before it. */}
                    <div className="program-weeks-actions">
                        {weeks.length < MAX_WEEKS && <Button size="sm" variant="ghost" icon={<Plus aria-hidden />} onClick={addWeek}>{t("Add week")}</Button>}
                        {weeks.length > 1 && <Button size="sm" variant="ghost" icon={<Minus aria-hidden />} onClick={removeWeek}>{t("Remove week {count}", { count: weeks.length })}</Button>}
                    </div>
                </section>

                <section className="program-editor-section" aria-labelledby="program-days">
                    <div className="program-editor-head is-start">
                        <h3 id="program-days" className="program-editor-heading">{t("Days")}</h3>
                        <span className="program-muted">{t("{trainingDays} a week", { trainingDays })}</span>
                    </div>
                    <ul className="program-plan">
                        {WEEKDAYS.map(weekday => {
                            const template = templateOn(weekday);
                            const session = sessionOn(weekday);
                            return (
                                <li key={weekday}>
                                    <FilterMenu label={weekdayName(WEEKDAYS.indexOf(weekday))} single options={dayOptions} selected={[template?.id ?? REST]}
                                        onChange={v => { if (v[0]) changeDay(weekday, { templateId: v[0] === REST ? null : v[0]! }); }}
                                        trigger={{
                                            className: `program-plan-day${template || session ? " is-training" : ""}`,
                                            content: <>
                                                <span className="program-plan-label"><span aria-hidden>{weekdayName(WEEKDAYS.indexOf(weekday), "short")}</span><span className="sr-only">{weekdayName(WEEKDAYS.indexOf(weekday))}</span></span>
                                                <span className="program-plan-name">{template?.name ?? (session ? t("No strength") : t("Rest"))}</span>
                                            </>,
                                        }} />
                                    {cardio && (
                                        <div className="program-plan-cardio">
                                            <FilterMenu label={t("Cardio on {day}", { day: weekdayName(WEEKDAYS.indexOf(weekday)) })} single options={sessionOptions} selected={[session?.id ?? REST]}
                                                onChange={v => { if (v[0]) changeDay(weekday, v[0] === REST ? { cardioSessionId: null, longRun: false, fuelRehearsal: false } : { cardioSessionId: v[0]! }); }}
                                                trigger={{ className: "program-plan-cardio-pick", content: <span className="program-plan-name">{session?.name ?? t("No cardio")}</span> }} />
                                            {session && <>
                                                <Switch label={t("Long run on {day}", { day: weekdayName(WEEKDAYS.indexOf(weekday)) })} checked={dayOf(weekday).longRun} onChange={longRun => changeDay(weekday, { longRun })} />
                                                <Switch label={t("Fuel rehearsal on {day}", { day: weekdayName(WEEKDAYS.indexOf(weekday)) })} checked={dayOf(weekday).fuelRehearsal} onChange={fuelRehearsal => changeDay(weekday, { fuelRehearsal })} />
                                            </>}
                                        </div>
                                    )}
                                </li>
                            );
                        })}
                    </ul>
                    {templates.length === 0 && <p className="program-muted">{t("Make a template first: a program plans templates on days.")}</p>}
                </section>

                {error && <p className="ui-field-hint error" role="alert">{error}</p>}
                <div className="program-actions">
                    <Button variant="ghost" onClick={onCancel}>{t("Cancel")}</Button>
                    <Button type="submit" variant="primary" busy={busy} disabled={!name.trim() || !!issue}>{t("Save")}</Button>
                </div>
            </form>
        </Card>
    );
}

export default ProgramEditor;
