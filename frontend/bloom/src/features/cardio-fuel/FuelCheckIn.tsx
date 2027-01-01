import { useEffect, useState } from "react";
import Card from "../../components/ui/Card.tsx";
import CardHeader from "../../components/ui/CardHeader.tsx";
import Button from "../../components/ui/Button.tsx";
import StatGrid from "../../components/ui/StatGrid.tsx";
import Chip from "../../components/ui/Chip.tsx";
import Field, { FieldGrid } from "../../components/ui/Field.tsx";
import Input from "../../components/ui/Input.tsx";
import Segmented from "../../components/general/Segmented.tsx";
import { usePreferences } from "../../context/PreferencesContext.tsx";
import { cardioFuelOn } from "../../components/navigation.ts";
import { getCardioFuel, logIntake, type CardioFuel, type Race } from "./api.ts";
import { sessionMinutes, type CardioExercise } from "./sessionMinutes.ts";
import { readGel, readBottle } from "./gel.ts";
import { formatMinutes } from "./duration.ts";
import LimitSuggestion from "./LimitSuggestion.tsx";
import { plannedUnits, type Intake } from "./fuelMath.ts";
import { t } from "../../i18n/index.ts";
import "./cardio-fuel.css";

/** Older sessions aren't asked about: nobody remembers. */
const DAYS = 7;
const skipKey = (id: string) => `bloom.cardiofuel.skip.${id}`;

interface Props { workoutId: string; loggedAt: string; exercises: CardioExercise[] }

function Content({ workoutId, loggedAt, minutes, onSaved }: { workoutId: string; loggedAt: string; minutes: number; onSaved?: (fuel: CardioFuel) => void }) {
    const [fuel, setFuel] = useState<CardioFuel | null>(null);
    const [skipped, setSkipped] = useState(() => { try { return !!localStorage.getItem(skipKey(workoutId)); } catch { return false; } });
    const [typed, setTyped] = useState<string | null>(null);
    const [taken, setTaken] = useState<boolean[]>([]);
    const [stomach, setStomach] = useState<Intake["stomach"]>("Fine");
    const [saved, setSaved] = useState(false);
    const [failed, setFailed] = useState(false);
    useEffect(() => { getCardioFuel().then(setFuel, () => {}); }, []);

    if (!fuel || skipped) return null;
    if (saved) return <LimitSuggestion fuel={fuel} onChange={setFuel} />;
    if (fuel.intakes.some(i => i.workoutId === workoutId)) return null;
    const units = plannedUnits(minutes, fuel.limitGramsPerHour, readBottle(), readGel());
    const marked = units.reduce((sum, u, i) => sum + (taken[i] ? u.grams : 0), 0);
    const grams = typed ?? (units.length ? String(marked) : "");
    const amount = /^\d{1,4}$/.test(grams.trim()) ? Number(grams) : null;
    const unitLabel = (label: string) => {
        const [kind, n] = label.split(":");
        return kind === "bottle" ? t("Bottle {n}", { n }) : formatMinutes(Number(n));
    };

    function skip() {
        setSkipped(true);
        try { localStorage.setItem(skipKey(workoutId), "1"); } catch { /* asked again next time */ }
    }

    return (
        <Card as="section" className="fuel-card" aria-label={t("How did fueling go?")}>
            <CardHeader title={t("How did fueling go?")} as="h3" />
            {units.length > 0 && (
                <div className="fuel-units" role="group" aria-label={t("What you took")}>
                    <span className="fuel-muted">{t("What you took")}</span>
                    <div className="fuel-unit-chips">
                        {units.map((u, i) => (
                            <Chip key={u.label} selected={!!taken[i]} onClick={() => { setTyped(null); setTaken(units.map((_, j) => (j === i ? !taken[j] : !!taken[j]))); }}>
                                {unitLabel(u.label)}
                            </Chip>
                        ))}
                    </div>
                </div>
            )}
            <FieldGrid>
                <Field label={t("Carbs")}><Input value={grams} suffix="g" inputMode="numeric" onChange={e => setTyped(e.target.value)} /></Field>
                <Field label={t("Stomach")}>
                    <Segmented label={t("Stomach")} fill size="sm" value={stomach} onChange={setStomach}
                        options={[{ value: "Fine", label: t("Fine") }, { value: "Off", label: t("A bit off") }, { value: "Bad", label: t("Bad") }]} />
                </Field>
            </FieldGrid>
            {failed && <p role="alert" className="ui-field-hint error">{t("Couldn't save this. Try again.")}</p>}
            <div className="fuel-form-actions">
                <Button variant="ghost" onClick={skip}>{t("Skip")}</Button>
                <Button variant="soft" disabled={amount == null} onClick={() => {
                    logIntake(workoutId, { at: loggedAt, minutes, grams: amount!, stomach })
                        .then(f => { setFuel(f); setSaved(true); onSaved?.(f); }, () => setFailed(true));
                }}>{t("Save")}</Button>
            </div>
        </Card>
    );
}

/** Asked once on a saved session of an hour or more of cardio, logged or imported. */
export default function FuelCheckIn({ workoutId, loggedAt, exercises }: Props) {
    const on = cardioFuelOn(usePreferences().preferences);
    const [now] = useState(() => Date.now());
    const minutes = sessionMinutes(exercises);
    if (!on || !minutes || minutes < 60 || now - Date.parse(loggedAt) > DAYS * 86_400_000) return null;
    return <Content key={workoutId} workoutId={workoutId} loggedAt={loggedAt} minutes={minutes} />;
}

/** The same question about a race, however long ago: kept with the workout it was, or with the race itself. Answered, it shows what was taken. */
export function RaceCheckIn({ race, fuel, onChange }: { race: Race; fuel: CardioFuel; onChange: (fuel: CardioFuel) => void }) {
    const key = race.result?.workoutId ?? race.id;
    const taken = fuel.intakes.find(i => i.workoutId === key || i.workoutId === race.id);
    const minutes = Math.max(1, Math.round((race.result?.seconds ?? race.minutes * 60) / 60));
    if (taken) return (
        <Card as="section" aria-label={t("Fuel")}>
            <CardHeader title={t("Fuel")} />
            <StatGrid stats={[{ label: t("Carbs"), value: taken.grams, unit: "g" }, { label: t("An hour"), value: Math.round(taken.grams * 60 / taken.minutes), unit: "g" },
                { label: t("Stomach"), value: taken.stomach === "Fine" ? t("Fine") : taken.stomach === "Off" ? t("A bit off") : t("Bad") }]} />
        </Card>
    );
    return minutes < 60 ? null : <Content workoutId={key} loggedAt={`${race.date}T${race.startTime}`} minutes={minutes} onSaved={onChange} />;
}
