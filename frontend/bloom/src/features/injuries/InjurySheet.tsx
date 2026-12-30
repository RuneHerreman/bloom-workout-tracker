import { useState, type FormEvent, type RefObject } from "react";
import { Trash2 } from "../../components/icons/index.tsx";
import Segmented from "../../components/general/Segmented.tsx";
import { SkeletonText } from "../../components/general/Skeleton.tsx";
import Button from "../../components/ui/Button.tsx";
import Checkbox from "../../components/ui/Checkbox.tsx";
import Combobox from "../../components/ui/Combobox.tsx";
import DatePicker from "../../components/ui/DatePicker.tsx";
import Field, { FieldGrid } from "../../components/ui/Field.tsx";
import Select from "../../components/ui/Select.tsx";
import Sheet from "../../components/ui/Sheet.tsx";
import SheetActions from "../../components/ui/SheetActions.tsx";
import { localToday } from "../body/api.ts";
import { peekExercises, searchExercises } from "../exercises/api.ts";
import { useLoad } from "../insights/metric/useLoad.ts";
import { deleteInjury, saveInjury, suggestInjuryExercises, type InjuryArea, type InjuryData, type InjurySide } from "./api.ts";
import { INJURY_AREAS, areaName, hasSides, tickList, ticksToSave, type Ticks } from "./injuries.ts";
import "./injuries.css";
import { t } from "../../i18n/index.ts";

const ticksOf = (injury: InjuryData | null): Ticks =>
    injury ? Object.fromEntries([...injury.avoid.map(id => [id, true]), ...injury.fine.map(id => [id, false])]) : {};

/** An injury (#396): where, since when, and which exercises to avoid. Bloom suggests them from the area; the ticks decide. */
function InjurySheet({ anchor, injury, onClose }: { anchor: RefObject<HTMLElement | null>; injury: InjuryData | null; onClose: () => void }) {
    const today = localToday();
    const [area, setArea] = useState<InjuryArea | "">(injury?.area ?? "");
    const [side, setSide] = useState<InjurySide | "Both">(injury?.side ?? "Both");
    const [from, setFrom] = useState(injury?.start ?? today);
    const [still, setStill] = useState(injury ? injury.end === null : true);
    const [last, setLast] = useState(injury?.end ?? today);
    const [ticks, setTicks] = useState<Ticks>(() => ticksOf(injury));
    const [error, setError] = useState<string | null>(null);
    const [saving, setSaving] = useState(false);

    const exercises = useLoad("exercises", () => searchExercises(), peekExercises).data ?? [];
    // An injury that's over keeps its list as it was.
    const asks = area !== "" && (injury?.end == null || area !== injury.area);
    const suggested = useLoad(asks ? `injury-suggestions:${area}` : null, () => suggestInjuryExercises(area as InjuryArea));
    const isNew = area !== injury?.area;
    const names = new Map(exercises.map(e => [e.id, e.name]));
    const list = tickList(suggested.data ?? [], ticks, isNew)
        .filter(e => names.has(e.id)).sort((a, b) => names.get(a.id)!.localeCompare(names.get(b.id)!));
    const listed = new Set(list.map(e => e.id));
    const anyTicked = list.some(e => e.ticked);

    function pickArea(next: InjuryArea) {
        setArea(next);
        // Another area, another list; back to the saved one brings its own back.
        setTicks(next === injury?.area ? ticksOf(injury) : {});
    }

    async function run(save: () => Promise<unknown>) {
        setError(null);
        setSaving(true);
        try { await save(); onClose(); }
        catch (e) {
            setSaving(false);
            setError((e as { error?: string })?.error ?? t("Couldn't save, try again."));
        }
    }

    function submit(e: FormEvent) {
        e.preventDefault();
        if (saving) return;
        const end = still ? null : last;
        if (!area) { setError(t("Pick where it is.")); return; }
        if (!from || (!still && !last) || from > today || (end && end > today)) { setError(t("Pick today or an earlier day.")); return; }
        if (end && end < from) { setError(t("The last day can't be before the first.")); return; }
        void run(() => saveInjury(injury?.id ?? null, {
            area, start: from, end, side: hasSides(area) && side !== "Both" ? side : null, ...ticksToSave(list, ticks, isNew),
        }));
    }

    return (
        <Sheet title={injury ? t("Injury") : t("Add an injury")} anchor={anchor} width={22} onClose={onClose}>
            <form className="injury-form" onSubmit={submit} noValidate>
                <Field label={t("Where")}>
                    <Select value={area} onChange={v => pickArea(v as InjuryArea)}
                        options={[...(area ? [] : [{ value: "", label: t("Pick a body area") }]), ...INJURY_AREAS.map(a => ({ value: a, label: areaName(a) }))]} />
                </Field>
                {area && hasSides(area) && (
                    <Segmented label={t("Side")} fill value={side} onChange={setSide}
                        options={[{ value: "Left", label: t("Left") }, { value: "Right", label: t("Right") }, { value: "Both", label: t("Both") }]} />
                )}
                <FieldGrid>
                    <Field label={t("First day")}><DatePicker value={from} max={today} required onChange={setFrom} aria-label={t("First day")} /></Field>
                    {!still && <Field label={t("Last day")}><DatePicker value={last} min={from} max={today} required onChange={setLast} aria-label={t("Last day")} /></Field>}
                </FieldGrid>
                <Checkbox label={t("It's still there")} checked={still} onChange={e => setStill(e.target.checked)} />
                {area && (
                    <fieldset className="injury-exercises">
                        <legend className="sr-only">{t("Exercises to avoid")}</legend>
                        <div className="injury-exercises-head">
                            <span className="ui-field-label" aria-hidden>{t("Exercises to avoid")}</span>
                            {list.length > 1 && (
                                <Button size="sm" variant="ghost" onClick={() => setTicks({ ...ticks, ...Object.fromEntries(list.map(e => [e.id, !anyTicked])) })}>
                                    {anyTicked ? t("Untick all") : t("Tick all")}
                                </Button>
                            )}
                        </div>
                        {suggested.loading ? <div role="status" aria-label={t("Loading")}><SkeletonText lines={3} /></div>
                            : <div className="injury-exercises-list">{list.map(e => <Checkbox key={e.id} label={names.get(e.id)} checked={e.ticked} onChange={x => setTicks({ ...ticks, [e.id]: x.target.checked })} />)}</div>}
                        <Field label={t("Add an exercise")}>
                            <Combobox value="" placeholder={t("Search")} onChange={id => { if (id) setTicks({ ...ticks, [id]: true }); }}
                                options={exercises.filter(e => !listed.has(e.id)).map(e => ({ value: e.id, label: e.name }))} />
                        </Field>
                    </fieldset>
                )}
                {error && <p className="ui-field-hint error" role="alert">{error}</p>}
                <SheetActions>
                    {injury && (
                        <Button variant="ghost" iconOnly label={t("Delete")} icon={<Trash2 aria-hidden />} disabled={saving} onClick={() => void run(() => deleteInjury(injury.id))} />
                    )}
                    <Button variant="primary" type="submit" disabled={saving || (!!area && suggested.loading)}>{saving ? t("Saving…") : t("Save")}</Button>
                </SheetActions>
            </form>
        </Sheet>
    );
}

export default InjurySheet;
