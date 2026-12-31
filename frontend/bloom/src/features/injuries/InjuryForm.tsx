import { useId, useState, type FormEvent } from "react";
import { Trash2 } from "../../components/icons/index.tsx";
import Segmented from "../../components/general/Segmented.tsx";
import Button from "../../components/ui/Button.tsx";
import Chip from "../../components/ui/Chip.tsx";
import DateButton from "../../components/ui/DateButton.tsx";
import SettingRow from "../../components/ui/SettingRow.tsx";
import SheetActions from "../../components/ui/SheetActions.tsx";
import { localToday } from "../body/api.ts";
import { peekExercises, searchExercises } from "../exercises/api.ts";
import { shiftDate } from "../food/timeline.ts";
import { useLoad } from "../insights/metric/useLoad.ts";
import { deleteInjury, saveInjury, suggestInjuryExercises, type InjuryArea, type InjuryData, type InjurySide } from "./api.ts";
import AvoidPicker from "./AvoidPicker.tsx";
import { INJURY_AREAS, areaName, hasSides, tickList, ticksToSave, type Ticks } from "./injuries.ts";
import "../sick-days/sick-days.css";
import "./injuries.css";
import { t } from "../../i18n/index.ts";

const ticksOf = (injury: InjuryData | null): Ticks =>
    injury ? Object.fromEntries([...injury.avoid.map(id => [id, true]), ...injury.fine.map(id => [id, false])]) : {};

/**
 * An injury (#396): where, since when, and which exercises to avoid. Bloom suggests them from the area; the ticks decide.
 * `healed` asks for the last day only.
 */
function InjuryForm({ injury, healed, onClose }: { injury: InjuryData | null; healed?: boolean; onClose: () => void }) {
    const today = localToday();
    const whereId = useId();
    const [area, setArea] = useState<InjuryArea | null>(injury?.area ?? null);
    const [side, setSide] = useState<InjurySide | "Both">(injury?.side ?? "Both");
    const [from, setFrom] = useState(injury?.start ?? today);
    /** "" = still there. */
    const [last, setLast] = useState(injury?.end ?? (healed && injury ? (injury.start < today ? shiftDate(today, -1) : today) : ""));
    const [ticks, setTicks] = useState<Ticks>(() => ticksOf(injury));
    const [error, setError] = useState<string | null>(null);
    const [saving, setSaving] = useState(false);

    const exercises = useLoad("exercises", () => searchExercises(), peekExercises).data;
    // An injury that's over keeps its list as it was.
    const asks = !healed && area !== null && (injury?.end == null || area !== injury.area);
    const suggested = useLoad(asks ? `injury-suggestions:${area}` : null, () => suggestInjuryExercises(area!));
    const isNew = area !== injury?.area;
    const names = new Map((exercises ?? []).map(e => [e.id, e.name]));
    const list = tickList(suggested.data ?? [], ticks, isNew)
        .filter(e => names.has(e.id)).map(e => ({ ...e, name: names.get(e.id)! })).sort((a, b) => a.name.localeCompare(b.name));
    const listed = new Set(list.map(e => e.id));
    // Without the names the list looks empty: saving then would drop the exercises.
    const waiting = !healed && area !== null && (suggested.loading || !exercises);

    function pickArea(next: InjuryArea) {
        setArea(next);
        setError(null);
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
        const end = last || null;
        if (!area) { setError(t("Pick where it is.")); return; }
        if (end && end < from) { setError(t("The last day can't be before the first.")); return; }
        void run(() => saveInjury(injury?.id ?? null, healed && injury
            ? { area: injury.area, side: injury.side, start: injury.start, end, avoid: injury.avoid, fine: injury.fine }
            : { area, start: from, end, side: hasSides(area) && side !== "Both" ? side : null, ...ticksToSave(list, ticks, isNew) }));
    }

    return (
        <form className="break-form" onSubmit={submit} noValidate>
            {healed ? (
                <SettingRow label={t("Last day")} control={id => <DateButton label={t("Last day")} labelledBy={id} value={last} min={from} max={today} onChange={setLast} />} />
            ) : (
                <>
                    <div>
                        <span id={whereId} className="ui-field-label">{t("Where")}</span>
                        <div className="injury-areas" role="group" aria-labelledby={whereId}>
                            {INJURY_AREAS.map(a => <Chip key={a} selected={a === area} onClick={() => pickArea(a)}>{areaName(a)}</Chip>)}
                        </div>
                    </div>
                    {area && hasSides(area) && (
                        <Segmented label={t("Side")} fill value={side} onChange={setSide}
                            options={[{ value: "Left", label: t("Left") }, { value: "Right", label: t("Right") }, { value: "Both", label: t("Both") }]} />
                    )}
                    <div>
                        <SettingRow label={t("From")} control={id => <DateButton label={t("First day")} labelledBy={id} value={from} max={today} onChange={setFrom} />} />
                        <SettingRow label={t("Until")} control={id => <DateButton label={t("Last day")} labelledBy={id} value={last} min={from} max={today} empty={t("Still there")} onChange={setLast} />} />
                        {area && (
                            <SettingRow label={t("Exercises to avoid")} control={id => (
                                <AvoidPicker labelledBy={id} list={list} loading={waiting} onTick={more => setTicks({ ...ticks, ...more })}
                                    others={(exercises ?? []).filter(e => !listed.has(e.id))} />
                            )} />
                        )}
                    </div>
                </>
            )}
            {error && <p className="ui-field-hint error" role="alert">{error}</p>}
            <SheetActions>
                {injury && !healed && (
                    <Button variant="ghost" iconOnly label={t("Delete")} icon={<Trash2 aria-hidden />} disabled={saving} onClick={() => void run(() => deleteInjury(injury.id))} />
                )}
                <Button variant="primary" type="submit" disabled={saving || waiting}>{saving ? t("Saving…") : t("Save")}</Button>
            </SheetActions>
        </form>
    );
}

export default InjuryForm;
