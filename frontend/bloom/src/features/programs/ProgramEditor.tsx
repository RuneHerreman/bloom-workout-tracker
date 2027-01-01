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

/** A day while editing: no template yet is rest. */
type DraftDay = Omit<ProgramDayData, "templateId"> & { templateId: string | null };

const hasCardio = (template: WorkoutTemplate) => template.exercises.some(e => e.sets.some(s => s.type === "Cardio"));
const hasStrength = (template: WorkoutTemplate) => template.exercises.some(e => e.sets.some(s => s.type !== "Cardio"));

interface ProgramEditorProps {
    /** The program to change; null for a new one. */
    program: ProgramData | null;
    templates: WorkoutTemplate[];
    onSave: (body: CreateProgramBody) => Promise<void>;
    onCancel: () => void;
}

/**
 * The week to repeat as seven day tiles (each a template or rest), then the block of weeks as a table: a preset, then
 * tweaked, the progression reading down a column. The table shows what the days train: RIR, reps and sets for
 * strength, km for cardio. Hidden columns keep their values.
 */
function ProgramEditor({ program, templates, onSave, onCancel }: ProgramEditorProps) {
    const cardio = useFeature("cardio");
    const [name, setName] = useState(program?.name ?? "");
    const [days, setDays] = useState<Record<string, DraftDay>>(() => Object.fromEntries(program?.days.map(d => [d.weekday, d]) ?? []));
    const dayOf = (weekday: string): DraftDay => days[weekday] ?? { weekday, templateId: null, longRun: false, fuelRehearsal: false, lighterLegs: false };
    const changeDay = (weekday: string, patch: Partial<DraftDay>) => setDays(d => ({ ...d, [weekday]: { ...dayOf(weekday), ...patch } }));
    // The preset each part came from: picking one never touches the other part.
    const [preset, setPreset] = useState<{ strength: string | null; cardio: string | null }>({ strength: program ? null : PRESETS[0]!.id, cardio: null });
    const [weeks, setWeeks] = useState<ProgramWeekData[]>(() => program?.weeks ?? PRESETS[0]!.weeks);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const change = (at: number, patch: Partial<ProgramWeekData>) => {
        setPreset(p => ({ strength: "rir" in patch || "repsDelta" in patch || "setDelta" in patch || "deload" in patch ? null : p.strength,
            cardio: "cardioKm" in patch || "deload" in patch ? null : p.cardio }));
        // Km typed by hand replaces how a plan built for a race spread them.
        setWeeks(list => list.map((w, j) => (j === at ? { ...w, ...patch, ...("cardioKm" in patch && { distances: [] }) } : w)));
    };

    function pickStrength(id: string) {
        const block = PRESETS.find(p => p.id === id)!.weeks;
        setPreset(p => ({ ...p, strength: id }));
        // Over a race block the strength block repeats to its length, and its deloads stay the race's recovery weeks.
        setWeeks(list => list.some(w => w.cardioKm != null)
            ? list.map((w, i) => { const s = block[i % block.length]!; return { ...w, rir: s.rir, repsDelta: s.repsDelta, setDelta: s.setDelta }; })
            : block);
    }

    function pickRace(id: string) {
        const block = RACE_PRESETS.find(p => p.id === id)!.weeks;
        setPreset(p => ({ ...p, cardio: id }));
        // The strength progression carries over, repeating to the race block's length; the race sets the recovery weeks.
        setWeeks(list => {
            const strength = list.filter(w => !w.deload);
            return block.map((r, i) => {
                const s = strength.length ? strength[i % strength.length]! : r;
                return r.deload ? { ...r, rir: 4, repsDelta: 0, setDelta: 0 } : { ...r, rir: s.rir, repsDelta: s.repsDelta, setDelta: s.setDelta };
            });
        });
    }

    // A new week goes before a closing deload, as a copy of the last training week.
    function addWeek() {
        setPreset({ strength: null, cardio: null });
        setWeeks(list => {
            const last = list[list.length - 1]!;
            if (!last.deload) return [...list, last];
            const training = [...list].reverse().find(w => !w.deload) ?? { ...last, deload: false };
            return [...list.slice(0, -1), training, last];
        });
    }

    function removeWeek() {
        setPreset({ strength: null, cardio: null });
        setWeeks(list => list.slice(0, -1));
    }

    async function submit(e: FormEvent) {
        e.preventDefault();
        setBusy(true);
        setError(null);
        try {
            await onSave({
                name: name.trim(), weeks,
                // A deleted template leaves its day as rest; long run and fuel rehearsal only stay on a day with cardio.
                days: WEEKDAYS.flatMap((weekday): ProgramDayData[] => {
                    const d = dayOf(weekday);
                    const template = templates.find(entry => entry.id === d.templateId);
                    if (!template) return [];
                    const withCardio = hasCardio(template);
                    return [{ weekday, templateId: template.id, longRun: withCardio && d.longRun, fuelRehearsal: withCardio && d.fuelRehearsal, lighterLegs: d.lighterLegs }];
                }),
            });
        } catch (err) {
            setError((err as { error?: string })?.error ?? t("Couldn't save the program, try again."));
            setBusy(false);
        }
    }

    const templateOn = (weekday: string) => templates.find(entry => entry.id === dayOf(weekday).templateId);
    const trainingDays = WEEKDAYS.filter(w => templateOn(w)).length;
    const dayOptions = [{ value: REST, label: t("Rest") }, ...templates.map(entry => ({ value: entry.id, label: entry.name }))];
    // The columns follow the days; with no day picked yet, everything shows.
    const picked = WEEKDAYS.flatMap(w => templateOn(w) ?? []);
    const showStrength = picked.length === 0 || picked.some(hasStrength);
    const showCardio = cardio && (picked.length === 0 || picked.some(hasCardio));
    const issue = showCardio ? cardioGrowthIssue(weeks) : null;

    return (
        <Card as="section" className="program-editor" aria-label={program ? t("Edit {name}", { name: program.name }) : t("New program")}>
            <form onSubmit={e => void submit(e)}>
                <Field label={t("Name")}><Input value={name} maxLength={100} required placeholder={t("Spring strength block")} onChange={e => setName(e.target.value)} /></Field>

                <section className="program-editor-section" aria-labelledby="program-days">
                    <div className="program-editor-head is-start">
                        <h3 id="program-days" className="ui-card-title">{t("Days")}</h3>
                        <span className="program-muted">{t("{trainingDays} a week", { trainingDays })}</span>
                    </div>
                    <ul className="program-plan">
                        {WEEKDAYS.map(weekday => {
                            const template = templateOn(weekday);
                            return (
                                <li key={weekday}>
                                    <FilterMenu label={weekdayName(WEEKDAYS.indexOf(weekday))} single options={dayOptions} selected={[template?.id ?? REST]}
                                        onChange={v => { if (v[0]) changeDay(weekday, { templateId: v[0] === REST ? null : v[0]! }); }}
                                        trigger={{
                                            className: `program-plan-day${template ? " is-training" : ""}`,
                                            content: <>
                                                <span className="program-plan-label"><span aria-hidden>{weekdayName(WEEKDAYS.indexOf(weekday), "short")}</span><span className="sr-only">{weekdayName(WEEKDAYS.indexOf(weekday))}</span></span>
                                                <span className="program-plan-name">{template?.name ?? t("Rest")}</span>
                                            </>,
                                        }} />
                                </li>
                            );
                        })}
                    </ul>
                    {templates.length === 0 && <p className="program-muted">{t("Make a template first: a program plans templates on days.")}</p>}
                </section>

                <section className="program-editor-section" aria-labelledby="program-weeks">
                    <div className="program-editor-head">
                        <h3 id="program-weeks" className="ui-card-title">{t("Weeks")}</h3>
                        <div className="program-presets" role="group" aria-label={t("Start from")}>
                            {showStrength && PRESETS.map(p => <Chip key={p.id} selected={preset.strength === p.id} onClick={() => pickStrength(p.id)}>{p.label}</Chip>)}
                            {showCardio && RACE_PRESETS.map(p => <Chip key={p.id} selected={preset.cardio === p.id} onClick={() => pickRace(p.id)}>{p.label}</Chip>)}
                        </div>
                    </div>
                    <div className="program-weeks-scroll">
                        <table className="program-weeks">
                            <thead>
                                <tr>
                                    <th scope="col"><span className="sr-only">{t("Week")}</span></th>
                                    {showStrength && <>
                                        <th scope="col">{t("RIR")}</th>
                                        <th scope="col">{t("Reps")}</th>
                                        <th scope="col">{t("Sets")}</th>
                                    </>}
                                    {showCardio && <th scope="col">{t("Km")}</th>}
                                    <th scope="col">
                                        <span className="program-weeks-deload">{t("Deload")}{" "}<InfoHint title={t("Deload")}>{t("A lighter week: 40% fewer sets. Reps and sets always move from each template's own. Deloads are a coaching convention, not a research result.")}</InfoHint></span>
                                    </th>
                                </tr>
                            </thead>
                            <tbody>
                                {weeks.map((w, i) => (
                                    <tr key={i} className={w.deload ? "is-deload" : undefined}>
                                        <th scope="row"><span className="program-weeks-word">{t("Week")}{" "}</span><span className="program-weeks-short" aria-hidden>W</span>{i + 1}</th>
                                        {showStrength && <>
                                        <td><Select size="sm" quiet compact aria-label={t("Week {value} RIR", { value: i + 1 })} value={w.rir == null ? "" : String(w.rir)} options={RIRS}
                                            onChange={v => change(i, { rir: v === "" ? null : Number(v) })} /></td>
                                        <td><Select size="sm" quiet compact aria-label={t("Week {value} reps", { value: i + 1 })} value={String(w.repsDelta)} options={DELTAS}
                                            onChange={v => change(i, { repsDelta: Number(v) })} /></td>
                                        <td><Select size="sm" quiet compact aria-label={t("Week {value} sets", { value: i + 1 })} value={String(w.setDelta)} options={DELTAS}
                                            onChange={v => change(i, { setDelta: Number(v) })} /></td>
                                        </>}
                                        {showCardio && <td><Input className="program-km" type="number" inputMode="decimal" min={0} max={500} step={0.5} aria-label={t("Week {value} cardio km", { value: i + 1 })}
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
