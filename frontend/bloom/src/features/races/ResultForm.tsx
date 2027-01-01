import { useState, type RefObject } from "react";
import Button from "../../components/ui/Button.tsx";
import Field from "../../components/ui/Field.tsx";
import Segmented from "../../components/general/Segmented.tsx";
import Select from "../../components/ui/Select.tsx";
import Sheet from "../../components/ui/Sheet.tsx";
import SheetActions from "../../components/ui/SheetActions.tsx";
import DurationInput from "../templates/components/DurationInput.tsx";
import type { Race, RaceResult } from "../cardio-fuel/api.ts";
import type { LoggedWorkout } from "../logbook/api.ts";
import { formatDuration, parseDuration } from "../../utils/workoutUtils.ts";
import { clock } from "./raceMath.ts";
import { t } from "../../i18n/index.ts";

const LEGS = [["swimSeconds", t("Swim")], ["transition1Seconds", t("Swim to bike")], ["bikeSeconds", t("Bike")], ["transition2Seconds", t("Bike to run")], ["runSeconds", t("Run")]] as const;
const toText = (s: number | null) => s ? formatDuration(Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60) : null;
const toSeconds = (text: string | null) => { const [h, m, s] = parseDuration(text); return h * 3600 + m * 60 + s || null; };
const EMPTY: RaceResult = { seconds: 0, swimSeconds: null, transition1Seconds: null, bikeSeconds: null, transition2Seconds: null, runSeconds: null, feel: null, workoutId: null };

/** How the race went: its time (a triathlon's per leg), how it felt and which logged workout it is. */
export default function ResultForm({ race, found, day, anchor, onSave, onClose }: {
    race: Race;
    /** What that day's workouts say. */
    found: RaceResult | null;
    /** The workouts logged on race day. */
    day: LoggedWorkout[];
    anchor: RefObject<HTMLElement | null>;
    onSave: (result: RaceResult | null) => Promise<void>;
    onClose: () => void;
}) {
    const [result, setResult] = useState<RaceResult>(race.result ?? found ?? EMPTY);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(false);
    const tri = race.sport === "Triathlon";
    const legs = LEGS.reduce((sum, [key]) => sum + (result[key] ?? 0), 0);
    const seconds = tri ? legs : result.seconds;
    async function save(next: RaceResult | null) {
        setBusy(true);
        try { await onSave(next); onClose(); } catch { setError(true); setBusy(false); }
    }
    return (
        <Sheet title={t("How did it go?")} anchor={anchor} onClose={onClose} width={22}>
            <form className="race-form" onSubmit={e => { e.preventDefault(); if (seconds) void save({ ...result, seconds }); }}>
                {tri ? <>
                    {LEGS.map(([key, label]) => (
                        <div key={key} className="race-leg"><span>{label}</span><DurationInput label={label} value={toText(result[key])} onChange={v => setResult(r => ({ ...r, [key]: toSeconds(v) }))} /></div>
                    ))}
                    <p className="race-muted">{t("{time} in total", { time: clock(seconds) })}</p>
                </> : (
                    <div className="race-leg"><span>{t("Time")}</span><DurationInput label={t("Time")} value={toText(result.seconds)} onChange={v => setResult(r => ({ ...r, seconds: toSeconds(v) ?? 0 }))} /></div>
                )}
                <Field label={t("How it felt")}>
                    <Segmented label={t("How it felt")} size="sm" fill value={String(result.feel ?? "")} onChange={v => setResult(r => ({ ...r, feel: Number(v) }))}
                        options={[{ value: "1", label: t("Bad") }, { value: "2", label: t("Hard") }, { value: "3", label: t("OK") }, { value: "4", label: t("Good") }, { value: "5", label: t("Great") }]} />
                </Field>
                {day.length > 0 && (
                    <Field label={t("Workout")}>
                        <Select value={result.workoutId ?? ""} onChange={v => setResult(r => ({ ...r, workoutId: v || null }))}
                            options={[{ value: "", label: t("None") }, ...day.map(l => ({ value: l.id, label: l.name }))]} />
                    </Field>
                )}
                {error && <p role="alert" className="ui-field-hint error">{t("Couldn't save this. Try again.")}</p>}
                <SheetActions>
                    {race.result && <Button variant="danger-ghost" disabled={busy} onClick={() => void save(null)}>{t("Delete")}</Button>}
                    <Button type="submit" variant="primary" disabled={!seconds || busy}>{t("Save")}</Button>
                </SheetActions>
            </form>
        </Sheet>
    );
}
