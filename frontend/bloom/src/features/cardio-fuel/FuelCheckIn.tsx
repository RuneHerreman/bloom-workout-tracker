import { useEffect, useState } from "react";
import Card from "../../components/ui/Card.tsx";
import CardHeader from "../../components/ui/CardHeader.tsx";
import Button from "../../components/ui/Button.tsx";
import Field from "../../components/ui/Field.tsx";
import Input from "../../components/ui/Input.tsx";
import Segmented from "../../components/general/Segmented.tsx";
import { usePreferences } from "../../context/PreferencesContext.tsx";
import { cardioFuelOn } from "../../components/navigation.ts";
import { getCardioFuel, logIntake, type CardioFuel } from "./api.ts";
import { sessionMinutes, type CardioExercise } from "./sessionMinutes.ts";
import LimitSuggestion from "./LimitSuggestion.tsx";
import type { Intake } from "./fuelMath.ts";
import { t } from "../../i18n/index.ts";
import "./cardio-fuel.css";

/** Older sessions aren't asked about: nobody remembers. */
const DAYS = 7;
const skipKey = (id: string) => `bloom.cardiofuel.skip.${id}`;

interface Props { workoutId: string; loggedAt: string; exercises: CardioExercise[] }

function Content({ workoutId, loggedAt, minutes }: { workoutId: string; loggedAt: string; minutes: number }) {
    const [fuel, setFuel] = useState<CardioFuel | null>(null);
    const [skipped, setSkipped] = useState(() => { try { return !!localStorage.getItem(skipKey(workoutId)); } catch { return false; } });
    const [grams, setGrams] = useState("");
    const [stomach, setStomach] = useState<Intake["stomach"]>("Fine");
    const [saved, setSaved] = useState(false);
    const [failed, setFailed] = useState(false);
    useEffect(() => { getCardioFuel().then(setFuel, () => {}); }, []);

    if (!fuel || skipped) return null;
    if (saved) return <LimitSuggestion fuel={fuel} onChange={setFuel} />;
    if (fuel.intakes.some(i => i.workoutId === workoutId)) return null;
    const amount = /^\d{1,4}$/.test(grams.trim()) ? Number(grams) : null;

    function skip() {
        setSkipped(true);
        try { localStorage.setItem(skipKey(workoutId), "1"); } catch { /* asked again next time */ }
    }

    return (
        <Card as="section" className="fuel-card" aria-label={t("How did fueling go?")}>
            <CardHeader title={t("How did fueling go?")} as="h3" />
            <Field label={t("Carbs you took")}><Input value={grams} suffix="g" inputMode="numeric" onChange={e => setGrams(e.target.value)} /></Field>
            <Segmented label={t("Stomach")} fill value={stomach} onChange={setStomach}
                options={[{ value: "Fine", label: t("Fine") }, { value: "Off", label: t("A bit off") }, { value: "Bad", label: t("Bad") }]} />
            {failed && <p role="alert" className="ui-field-hint error">{t("Couldn't save this. Try again.")}</p>}
            <div className="fuel-form-actions">
                <Button variant="ghost" onClick={skip}>{t("Skip")}</Button>
                <Button variant="soft" disabled={amount == null} onClick={() => {
                    logIntake(workoutId, { at: loggedAt, minutes, grams: amount!, stomach })
                        .then(f => { setFuel(f); setSaved(true); }, () => setFailed(true));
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
