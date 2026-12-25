import { useEffect, useState, type RefObject } from "react";
import { getRacePredictions, type RacePredictionData } from "../predictions/api.ts";
import Sheet from "../../components/ui/Sheet.tsx";
import Field, { FieldGrid } from "../../components/ui/Field.tsx";
import Input from "../../components/ui/Input.tsx";
import TimePicker, { LengthPicker } from "../../components/ui/TimePicker.tsx";
import DatePicker from "../../components/ui/DatePicker.tsx";
import Button from "../../components/ui/Button.tsx";
import Segmented from "../../components/general/Segmented.tsx";
import { formatMinutes } from "./duration.ts";
import type { FuelSport } from "./fuelMath.ts";
import type { Race } from "./api.ts";
import { SPORTS } from "./sports.ts";
import { localToday } from "../body/api.ts";
import SheetActions from "../../components/ui/SheetActions.tsx";
import { t } from "../../i18n/index.ts";

const KM: Record<string, number> = { "5k": 5, "10k": 10, half: 21.0975, marathon: 42.195 };

export default function RaceForm({ race, anchor, onSave, onDelete, onClose }: {
    /** Null adds a new one. */
    race: Race | null;
    anchor: RefObject<HTMLElement | null>;
    onSave: (race: Race) => Promise<void>;
    onDelete: (id: string) => Promise<void>;
    onClose: () => void;
}) {
    const [name, setName] = useState(race?.name ?? "");
    const [date, setDate] = useState(race?.date ?? "");
    const [start, setStart] = useState(race?.startTime.slice(0, 5) ?? "09:00");
    const [sport, setSport] = useState<FuelSport>(race?.sport ?? "Running");
    const [km, setKm] = useState(race?.distanceKm?.toString() ?? "");
    const tri = sport === "Triathlon";
    const [time, setTime] = useState(race && !tri ? race.minutes : null);
    const [swim, setSwim] = useState(race?.swimMinutes ?? null);
    const [bike, setBike] = useState(race?.bikeMinutes ?? null);
    const [run, setRun] = useState(race?.sport === "Triathlon" ? race.minutes - (race.swimMinutes ?? 0) - (race.bikeMinutes ?? 0) : null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const [predictions, setPredictions] = useState<RacePredictionData[]>([]);
    useEffect(() => { getRacePredictions().then(p => setPredictions(p?.races ?? []), () => { /* type it yourself */ }); }, []);

    const legs = [swim, bike, run];
    const minutes = tri ? (legs.every(l => l != null) ? legs[0]! + legs[1]! + legs[2]! : null) : time;
    const distance = km.trim() === "" ? null : Number(km.replace(",", "."));
    const predicted = sport === "Running" && distance
        ? predictions.find(p => p.seconds && Math.abs(KM[p.key] - distance) < distance * 0.03)?.seconds
        : null;
    const ready = !!name.trim() && !!date && !!start && !!minutes && (distance == null || distance > 0);

    async function act(what: Promise<void>) {
        setBusy(true);
        try { await what; onClose(); }
        catch { setError(t("Couldn't save this. Try again.")); setBusy(false); }
    }

    return (
        <Sheet title={race ? t("Edit race") : t("Add a race")} anchor={anchor} onClose={onClose} width={24}>
            <form className="fuel-form" onSubmit={e => {
                e.preventDefault();
                if (!ready) return;
                void act(onSave({
                    id: race?.id ?? crypto.randomUUID(), name: name.trim(), date, startTime: `${start}:00`, sport,
                    distanceKm: distance, minutes, swimMinutes: tri ? legs[0] : null, bikeMinutes: tri ? legs[1] : null,
                }));
            }}>
                <Field label={t("Name")}><Input value={name} maxLength={100} onChange={e => setName(e.target.value)} /></Field>
                <FieldGrid>
                    <Field label={t("Date")}><DatePicker value={date} onChange={setDate} required min={race && race.date < localToday() ? race.date : localToday()} /></Field>
                    <Field label={t("Start time")}><TimePicker required value={start} onChange={setStart} /></Field>
                </FieldGrid>
                <Segmented label={t("Sport")} size="sm" options={SPORTS} value={sport} onChange={setSport} />
                {tri ? (
                    <FieldGrid cols={3}>
                        <Field label={t("Swim")}><LengthPicker value={swim} start={30} onChange={setSwim} /></Field>
                        <Field label={t("Bike")}><LengthPicker value={bike} onChange={setBike} /></Field>
                        <Field label={t("Run")}><LengthPicker value={run} onChange={setRun} /></Field>
                    </FieldGrid>
                ) : (
                    <FieldGrid>
                        <Field label={t("Distance")}><Input value={km} suffix="km" inputMode="decimal" onChange={e => setKm(e.target.value)} /></Field>
                        <Field label={t("Expected time")}><LengthPicker value={time} onChange={setTime} /></Field>
                    </FieldGrid>
                )}
                {predicted && Math.round(predicted / 60) !== time && (
                    <Button variant="link" onClick={() => setTime(Math.round(predicted / 60))}>
                        {t("Use your predicted time {time}", { time: formatMinutes(Math.round(predicted / 60)) })}
                    </Button>
                )}
                {error && <p role="alert" className="ui-field-hint error">{error}</p>}
                <SheetActions>
                    {race && <Button variant="danger-ghost" disabled={busy} onClick={() => void act(onDelete(race.id))}>{t("Delete")}</Button>}
                    <Button type="submit" variant="primary" disabled={!ready || busy}>{t("Save")}</Button>
                </SheetActions>
            </form>
        </Sheet>
    );
}
