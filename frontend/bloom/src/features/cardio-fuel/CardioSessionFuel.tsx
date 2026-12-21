import { useEffect, useState } from "react";
import { usePreferences } from "../../context/PreferencesContext.tsx";
import { cardioFuelOn } from "../../components/navigation.ts";
import { getCardioFuel, type Race } from "./api.ts";
import { getPrograms } from "../programs/api.ts";
import { activeProgram } from "../programs/programMath.ts";
import { rehearsalRate } from "./fuelMath.ts";
import { readGel } from "./gel.ts";
import FuelChoice from "./FuelChoice.tsx";
import FuelSchedule from "./FuelSchedule.tsx";
import { useFuelChoice } from "./useFuelChoice.ts";
import { t } from "../../i18n/index.ts";
import "./cardio-fuel.css";

/** What to take for a cardio session with steps: its own sport and time, nothing to type. Not for swims. */
function Content({ sport, minutes, sessionId }: { sport: "Running" | "Cycling"; minutes: number; sessionId?: string }) {
    const [limit, setLimit] = useState(60);
    const [race, setRace] = useState<Race | null>(null);
    const [bottle, setBottle] = useFuelChoice();
    useEffect(() => {
        getCardioFuel().then(async f => {
            setLimit(f.limitGramsPerHour);
            // A fuel rehearsal in the running plan practises the plan's race.
            const program = sessionId ? activeProgram(await getPrograms()) : null;
            const rehearsal = program?.days.some(d => d.cardioSessionId === sessionId && d.fuelRehearsal);
            setRace(rehearsal ? f.races.find(r => r.id === program!.raceId) ?? null : null);
        }, () => { /* the default limit */ });
    }, [sessionId]);
    return (
        <div className="fuel-card" aria-label={t("Cardio fuel")}>
            {race && <p className="fuel-muted">{t("Fuel rehearsal for {name}: the race rate.", { name: race.name })}</p>}
            <FuelChoice bottle={bottle} onChange={setBottle} />
            <FuelSchedule session={{ sport, minutes }} limit={limit} gelG={readGel()} bottleMl={bottle} rate={race ? rehearsalRate(race, limit) : undefined} />
        </div>
    );
}

export default function CardioSessionFuel({ sport, seconds, sessionId }: { sport: "Run" | "Ride" | "Swim"; seconds: number; sessionId?: string }) {
    const on = cardioFuelOn(usePreferences().preferences);
    const minutes = Math.round(seconds / 60);
    if (!on || sport === "Swim" || minutes < 60) return null;
    return <Content sport={sport === "Run" ? "Running" : "Cycling"} minutes={minutes} sessionId={sessionId} />;
}
