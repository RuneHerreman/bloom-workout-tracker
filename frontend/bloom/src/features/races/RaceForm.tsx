import { useEffect, useState, type RefObject } from "react";
import { getRacePredictions, type RacePredictionsData } from "../predictions/api.ts";
import Sheet from "../../components/ui/Sheet.tsx";
import Field, { FieldGrid } from "../../components/ui/Field.tsx";
import Input from "../../components/ui/Input.tsx";
import TimePicker, { LengthPicker } from "../../components/ui/TimePicker.tsx";
import DatePicker from "../../components/ui/DatePicker.tsx";
import Button from "../../components/ui/Button.tsx";
import Chip from "../../components/ui/Chip.tsx";
import Segmented from "../../components/general/Segmented.tsx";
import { formatMinutes } from "../cardio-fuel/duration.ts";
import type { FuelSport } from "../cardio-fuel/fuelMath.ts";
import type { Race, RaceEffort } from "../cardio-fuel/api.ts";
import { SPORTS } from "../cardio-fuel/sports.ts";
import { localToday } from "../body/api.ts";
import SheetActions from "../../components/ui/SheetActions.tsx";
import { predictedSeconds, runMinutes } from "./raceMath.ts";
import { t } from "../../i18n/index.ts";

/** The distances most races are over. */
const TRIATHLONS = [
    { label: t("Sprint"), km: ["0.75", "20", "5"] }, { label: t("Olympic"), km: ["1.5", "40", "10"] },
    { label: "70.3", km: ["1.9", "90", "21.1"] }, { label: t("Full"), km: ["3.8", "180", "42.2"] },
];
const RUNS = [{ label: "5 km", km: "5" }, { label: "10 km", km: "10" }, { label: t("Half"), km: "21.1" }, { label: t("Marathon"), km: "42.2" }];
const EFFORTS: { value: RaceEffort; label: string }[] = [{ value: "AllOut", label: t("All out") }, { value: "Steady", label: t("Steady") }, { value: "ForFun", label: t("For fun") }];

const typed = (text: string) => text.trim() === "" ? null : Number(text.replace(",", "."));
const text = (km: number | null | undefined) => km?.toString() ?? "";

export default function RaceForm({ race, anchor, onSave, onClose }: {
    /** Null adds a new one. */
    race: Race | null;
    anchor: RefObject<HTMLElement | null>;
    onSave: (race: Race) => Promise<void>;
    onClose: () => void;
}) {
    const [name, setName] = useState(race?.name ?? "");
    const [date, setDate] = useState(race?.date ?? "");
    const [start, setStart] = useState(race?.startTime.slice(0, 5) ?? "09:00");
    const [sport, setSport] = useState<FuelSport>(race?.sport ?? "Running");
    const [effort, setEffort] = useState<RaceEffort>(race?.effort ?? "AllOut");
    const [km, setKm] = useState(text(race?.distanceKm));
    const tri = sport === "Triathlon", wasTri = race?.sport === "Triathlon";
    const [time, setTime] = useState(race && !wasTri ? race.minutes : null);
    const [legKm, setLegKm] = useState([text(race?.swimKm), text(race?.bikeKm), text(race?.runKm)]);
    const [legMinutes, setLegMinutes] = useState<(number | null)[]>(wasTri ? [race.swimMinutes, race.bikeMinutes, runMinutes(race)] : [null, null, null]);
    const [transitions, setTransitions] = useState<(number | null)[]>(wasTri ? [race.transition1Minutes, race.transition2Minutes] : [3, 2]);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const [predictions, setPredictions] = useState<RacePredictionsData | null>(null);
    useEffect(() => { getRacePredictions().then(setPredictions, () => { /* type it yourself */ }); }, []);

    const sum = (list: (number | null)[]) => list.reduce<number>((a, b) => a + (b ?? 0), 0);
    const minutes = tri ? (legMinutes.every(l => l != null) ? sum(legMinutes) + sum(transitions) : null) : time;
    const distance = typed(km), legs = legKm.map(typed);
    const predicted = sport === "Running" ? predictedSeconds(predictions, distance) : null;
    const ready = !!name.trim() && !!date && !!start && !!minutes && (tri ? legs.every(l => l != null && l > 0) : distance != null && distance > 0);
    const replace = <T,>(list: T[], at: number, value: T) => list.map((v, i) => (i === at ? value : v));

    async function save() {
        setBusy(true);
        try {
            await onSave({
                id: race?.id ?? crypto.randomUUID(), name: name.trim(), date, startTime: `${start}:00`, sport, effort, minutes: minutes!,
                distanceKm: tri ? null : distance, swimMinutes: tri ? legMinutes[0]! : null, bikeMinutes: tri ? legMinutes[1]! : null,
                transition1Minutes: tri ? transitions[0]! : null, transition2Minutes: tri ? transitions[1]! : null,
                swimKm: tri ? legs[0]! : null, bikeKm: tri ? legs[1]! : null, runKm: tri ? legs[2]! : null,
                // The hills belong to the distance they were recorded over.
                course: race && race.sport === sport && race.distanceKm === (tri ? null : distance) && race.runKm === (tri ? legs[2] : null) ? race.course : null,
                result: race?.sport === sport ? race.result : null,
            });
            onClose();
        } catch { setError(t("Couldn't save this. Try again.")); setBusy(false); }
    }

    return (
        <Sheet title={race ? t("Edit race") : t("Add a race")} anchor={anchor} onClose={onClose} width={26}>
            <form className="race-form" onSubmit={e => { e.preventDefault(); if (ready) void save(); }}>
                <Field label={t("Name")}><Input value={name} maxLength={100} onChange={e => setName(e.target.value)} /></Field>
                <FieldGrid>
                    <Field label={t("Date")}><DatePicker value={date} onChange={setDate} required /></Field>
                    <Field label={t("Start time")}><TimePicker required value={start} onChange={setStart} /></Field>
                </FieldGrid>
                <Segmented label={t("Sport")} size="sm" options={SPORTS} value={sport} onChange={setSport} />
                {sport !== "Cycling" && (
                    <div className="race-chips" role="group" aria-label={t("Distance")}>
                        {tri ? TRIATHLONS.map(d => <Chip key={d.label} selected={d.km.every((v, i) => v === legKm[i])} onClick={() => setLegKm(d.km)}>{d.label}</Chip>)
                            : RUNS.map(d => <Chip key={d.km} selected={d.km === km} onClick={() => setKm(d.km)}>{d.label}</Chip>)}
                    </div>
                )}
                {tri ? <>
                    {[t("Swim"), t("Bike"), t("Run")].map((leg, i) => (
                        <FieldGrid key={leg}>
                            <Field label={leg}><Input value={legKm[i]} suffix="km" inputMode="decimal" onChange={e => setLegKm(replace(legKm, i, e.target.value))} /></Field>
                            <Field label={t("{leg} time", { leg })}><LengthPicker value={legMinutes[i]!} start={[30, 75, 55][i]} onChange={v => setLegMinutes(replace(legMinutes, i, v))} /></Field>
                        </FieldGrid>
                    ))}
                    <FieldGrid>
                        <Field label={t("Swim to bike")}><LengthPicker value={transitions[0]!} start={3} onChange={v => setTransitions(replace(transitions, 0, v))} /></Field>
                        <Field label={t("Bike to run")}><LengthPicker value={transitions[1]!} start={2} onChange={v => setTransitions(replace(transitions, 1, v))} /></Field>
                    </FieldGrid>
                    {minutes != null && <p className="race-muted">{t("{time} in total", { time: formatMinutes(minutes) })}</p>}
                </> : (
                    <FieldGrid>
                        <Field label={t("Distance")}><Input value={km} suffix="km" inputMode="decimal" onChange={e => setKm(e.target.value)} /></Field>
                        <Field label={t("Goal time")}><LengthPicker value={time} onChange={setTime} /></Field>
                    </FieldGrid>
                )}
                {predicted && Math.round(predicted / 60) !== time && (
                    <Button variant="link" onClick={() => setTime(Math.round(predicted / 60))}>
                        {t("Use your predicted time {time}", { time: formatMinutes(Math.round(predicted / 60)) })}
                    </Button>
                )}
                <Segmented label={t("Effort")} size="sm" options={EFFORTS} value={effort} onChange={setEffort} />
                {date && date < localToday() && !race && <p className="race-muted">{t("A race gone by: you can add how it went.")}</p>}
                {error && <p role="alert" className="ui-field-hint error">{error}</p>}
                <SheetActions><Button type="submit" variant="primary" disabled={!ready || busy}>{t("Save")}</Button></SheetActions>
            </form>
        </Sheet>
    );
}
